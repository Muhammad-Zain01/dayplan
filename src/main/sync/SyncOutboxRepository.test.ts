import { randomUUID } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { syncOutboxMigration } from '../database/migrations/v9SyncOutbox'
import { SyncFixture } from '../testing/syncFixtures'
import { TestDatabase, WORKSPACE_ID } from '../testing/testDatabase'
import { SYNCED_TABLE_NAMES, SYNCED_TABLES } from './syncedTables'

let fixture: SyncFixture
beforeEach(() => { fixture = new SyncFixture(null as never) })
afterEach(() => fixture.cleanUp())

const queued = (): string[] => fixture.database.prepare("SELECT table_name || ':' || row_id FROM sync_outbox ORDER BY change_seq").pluck().all() as string[]
const clear = (): void => { fixture.database.prepare('DELETE FROM sync_outbox').run() }

describe('sync outbox', () => {
  it('queues inserts and updates, keeping only the latest change of a row', () => {
    clear()
    const id = fixture.addTemplate('Morning')
    expect(queued()).toEqual([`task_templates:${id}`])
    const first = fixture.outbox.readBatch(0, 10).entries[0]!.changeSeq
    fixture.templates.delete(WORKSPACE_ID, id)
    expect(queued()).toEqual([`task_templates:${id}`])
    expect(fixture.outbox.readBatch(0, 10).entries[0]!.changeSeq).toBeGreaterThan(first)
  })

  it('queues changes made by another process', () => {
    clear()
    const other = new Database(fixture.database.name)
    other.prepare("UPDATE workspaces SET name = 'Renamed' WHERE id = ?").run(WORKSPACE_ID)
    other.close()
    expect(queued()).toEqual([`workspaces:${WORKSPACE_ID}`])
  })

  it('ignores heartbeats', () => {
    const session = fixture.sessions.createSession(WORKSPACE_ID, 'focus', 600, new Date('2026-12-18T09:00:00.000Z'))
    clear()
    fixture.sessions.heartbeat(session.id, new Date('2026-12-18T09:00:10.000Z'))
    expect(queued()).toEqual([])
    fixture.sessions.pauseSession(session.id, new Date('2026-12-18T09:00:20.000Z'))
    expect(queued().map((entry) => entry.split(':')[0]).sort()).toEqual(['focus_intervals', 'focus_sessions'])
  })

  it('queues every synced table', () => {
    fixture.seed()
    for (const table of SYNCED_TABLE_NAMES) {
      expect(queued().filter((entry) => entry.startsWith(`${table}:`)), table).toHaveLength(fixture.localCount(table))
      expect(fixture.localCount(table), table).toBeGreaterThan(0)
    }
  })

  it('leaves changed-again rows queued', () => {
    const id = fixture.addTemplate('Morning')
    const batch = fixture.outbox.readBatch(0, 50)
    fixture.templates.delete(WORKSPACE_ID, id)
    fixture.outbox.complete(batch.entries)
    expect(queued()).toEqual([`task_templates:${id}`])
  })

  it('brings queued parents along with their children', () => {
    fixture.seed()
    clear()
    const [entry] = fixture.database.prepare('SELECT id, goal_id FROM goal_progress_entries').all() as { id: string; goal_id: string }[]
    fixture.outbox.enqueue('goal_progress_entries', [entry!.id])
    fixture.outbox.enqueue('goals', [entry!.goal_id])
    const batch = fixture.outbox.readBatch(0, 1)
    expect(batch.entries.map((item) => item.tableName)).toEqual(['goal_progress_entries', 'goals'])
    expect(batch).toMatchObject({ done: false })
    expect(batch.rows.get('goals')).toHaveLength(1)
  })

  it('replaces characters Postgres cannot store', () => {
    const id = fixture.addTemplate('Bad \u0000 name \uD800')
    expect(fixture.outbox.readBatch(0, 50).rows.get('task_templates')?.find((row) => row.id === id)?.name).toBe('Bad \uFFFD name \uFFFD')
    const smile = fixture.addTemplate('Good 🎉')
    expect(fixture.outbox.readBatch(0, 50).rows.get('task_templates')?.find((row) => row.id === smile)?.name).toBe('Good 🎉')
  })
})

describe('sync outbox migration', () => {
  it('queues every row that existed before the upgrade', () => {
    const test = new TestDatabase()
    const database = test.database
    const now = '2026-12-01T00:00:00.000Z'
    for (const table of SYNCED_TABLE_NAMES) database.exec(`DROP TRIGGER sync_${table}_insert; DROP TRIGGER sync_${table}_update;`)
    database.exec('DROP TABLE sync_outbox; DROP TABLE sync_sequence; DROP TABLE sync_state;')
    for (let index = 0; index < 3; index += 1) {
      database.prepare("INSERT INTO task_templates (id, workspace_id, name, tasks_json, created_at, updated_at) VALUES (?, ?, 'T', '[]', ?, ?)").run(randomUUID(), WORKSPACE_ID, now, now)
    }
    syncOutboxMigration.apply(database, { startingVersion: 8 })
    const rows = database.prepare('SELECT table_name, COUNT(*) AS count FROM sync_outbox GROUP BY table_name ORDER BY table_name').all()
    expect(rows).toEqual([{ table_name: 'task_templates', count: 3 }, { table_name: 'workspaces', count: 3 }])
    const sequences = database.prepare('SELECT change_seq FROM sync_outbox ORDER BY change_seq').pluck().all()
    expect(sequences).toEqual([1, 2, 3, 4, 5, 6])
    expect(database.prepare('SELECT value FROM sync_sequence').pluck().get()).toBe(6)
    test.cleanUp()
  })
})

describe('synced table rules', () => {
  it('lists every local column, so a new one cannot be forgotten', () => {
    for (const table of SYNCED_TABLES) {
      const local = fixture.database.prepare('SELECT name FROM pragma_table_info(?)').pluck().all(table.name) as string[]
      const covered = new Set(table.columns.map((column) => (column.local && !column.local.startsWith('COALESCE') ? column.local : column.name)))
      expect(local.filter((column) => !covered.has(column)), table.name).toEqual([])
    }
  })

  it('never hard-deletes a synced row in application code', () => {
    const files = (readdirSync(join(__dirname, '..'), { recursive: true }) as string[]).filter((file) => file.endsWith('.ts') && !file.endsWith('.test.ts') && !file.includes('testing'))
    const pattern = new RegExp(`DELETE\\s+FROM\\s+(${SYNCED_TABLE_NAMES.join('|')})\\b`, 'i')
    expect(files.length).toBeGreaterThan(40)
    expect(files.filter((file) => pattern.test(readFileSync(join(__dirname, '..', file), 'utf8')))).toEqual([])
  })
})
