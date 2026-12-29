import Database from 'better-sqlite3'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { GoalSyncRepository } from '../sync/goals/GoalSyncRepository'
import { goalContent } from '../sync/goals/goalRows'
import { DatabaseMigrator } from './DatabaseMigrator'
import { DATABASE_MIGRATIONS } from './migrations'

const WORKSPACE = '00000000-0000-4000-8000-000000000001'
const AT = '2026-12-01T00:00:00.000Z'

let directory: string
let database: Database.Database
beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'dayplan-goal-types-'))
  database = new Database(join(directory, 'test.sqlite3'))
})
afterEach(() => { database.close(); rmSync(directory, { recursive: true, force: true }) })

const migrateTo = (version: number): void => new DatabaseMigrator({ database } as never, DATABASE_MIGRATIONS.filter((migration) => migration.version <= version)).migrate()

/** A goal as version 11 stored it, with the copy the last sync remembered. */
function oldGoal(id: string, priority: number, parent: string | null): void {
  database.prepare(`
    INSERT INTO goals (id, workspace_id, period_type, period_start, title, target_value, unit, priority, deadline, status, parent_goal_id, created_at, updated_at)
    VALUES (?, ?, 'week', '2026-12-14', ?, 4, 'posts', ?, '2026-12-20', 'active', ?, ?, ?)
  `).run(id, WORKSPACE, id, priority, parent, AT, AT)
  database.prepare('INSERT INTO goal_sync_copies (row_id, content) VALUES (?, ?)')
    .run(id, JSON.stringify(['week', '2026-12-14', id, 4, 'posts', priority, '2026-12-20', parent, null]))
}

describe('goal types migration', () => {
  it('turns priority and links into types without queueing or looking like an edit', () => {
    migrateTo(11)
    database.prepare('INSERT OR IGNORE INTO workspaces (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)').run(WORKSPACE, 'Work', AT, AT)
    oldGoal('top', 4, null)
    oldGoal('middle', 3, 'top')
    oldGoal('leaf', 4, 'middle')
    oldGoal('plain', 1, null)
    database.prepare('DELETE FROM sync_outbox').run()
    database.prepare("UPDATE goals SET title = title WHERE id = 'plain'").run()

    migrateTo(12)

    expect(database.prepare('SELECT id, goal_type, measure, parent_goal_id, updated_at FROM goals ORDER BY rowid').all()).toEqual([
      { id: 'top', goal_type: 'primary', measure: 'number', parent_goal_id: null, updated_at: AT },
      { id: 'middle', goal_type: 'secondary', measure: 'number', parent_goal_id: null, updated_at: AT },
      { id: 'leaf', goal_type: 'supporting', measure: 'number', parent_goal_id: 'middle', updated_at: AT },
      { id: 'plain', goal_type: 'secondary', measure: 'number', parent_goal_id: null, updated_at: AT },
    ])
    expect(database.prepare("SELECT row_id FROM sync_outbox WHERE table_name = 'goals'").pluck().all()).toEqual(['plain'])
    // The later columns must leave those remembered copies matching.
    migrateTo(13)
    const rows = new GoalSyncRepository(database)
    for (const id of ['top', 'middle', 'leaf', 'plain']) expect(rows.syncedContent(id)).toBe(goalContent(rows.get('goals', id)!))
  })
})

describe('goal checklists migration', () => {
  it('allows checklist goals and keeps measures, change times, and the upload queue', () => {
    migrateTo(12)
    database.prepare('INSERT OR IGNORE INTO workspaces (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)').run(WORKSPACE, 'Work', AT, AT)
    const insert = database.prepare(`
      INSERT INTO goals (id, workspace_id, period_type, period_start, title, target_value, unit, measure, deadline, status, created_at, updated_at)
      VALUES (?, ?, 'week', '2026-12-14', ?, 4, 'posts', ?, '2026-12-20', 'active', ?, ?)`)
    insert.run('count', WORKSPACE, 'count', 'number', AT, AT)
    insert.run('share', WORKSPACE, 'share', 'percentage', AT, AT)
    database.prepare('DELETE FROM sync_outbox').run()

    migrateTo(13)

    expect(database.prepare('SELECT id, measure, checklist, updated_at FROM goals ORDER BY rowid').all()).toEqual([
      { id: 'count', measure: 'number', checklist: null, updated_at: AT },
      { id: 'share', measure: 'percentage', checklist: null, updated_at: AT },
    ])
    expect(database.prepare('SELECT COUNT(*) FROM sync_outbox').pluck().get()).toBe(0)
    database.prepare("UPDATE goals SET measure = 'checklist' WHERE id = 'count'").run()
    expect(database.prepare('SELECT row_id FROM sync_outbox').pluck().all()).toEqual(['count'])
    expect(() => database.prepare("UPDATE goals SET measure = 'other' WHERE id = 'count'").run()).toThrow('CHECK')
    expect(database.pragma('foreign_key_check')).toEqual([])
  })
})
