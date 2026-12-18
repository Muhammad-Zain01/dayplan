import type Database from 'better-sqlite3'
import type { SyncBatch, SyncRow } from './remote/RemoteStore'
import { localExpression, SYNCED_TABLES, SYNCED_TABLE_NAMES, syncedTable, type SyncedTableName } from './syncedTables'

export interface OutboxEntry {
  tableName: SyncedTableName
  rowId: string
  changeSeq: number
}

export interface PendingBatch {
  entries: OutboxEntry[]
  rows: SyncBatch
  /** Last change looked at, so waiting entries don't hold up the ones behind them. */
  cursor: number
  /** True when there is nothing after this batch. */
  done: boolean
}

interface OutboxRow {
  table_name: SyncedTableName
  row_id: string
  change_seq: number
}

const ACTIVE_SESSIONS = "SELECT id FROM focus_sessions WHERE status IN ('running', 'paused') AND deleted_at IS NULL"
const ACTIVE_ENTRIES = `(
  (table_name = 'focus_sessions' AND row_id IN (${ACTIVE_SESSIONS}))
  OR (table_name = 'focus_intervals' AND row_id IN (SELECT id FROM focus_intervals WHERE session_id IN (${ACTIVE_SESSIONS})))
)`

// Postgres can't store these characters, and one of them would block every later upload.
const UNSTORABLE = /\u0000|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g

function storable(value: unknown): unknown {
  if (typeof value === 'string') return value.replace(UNSTORABLE, '\uFFFD')
  if (Array.isArray(value)) return value.map(storable)
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, storable(entry)]))
  return value
}

/** The queue of local changes waiting for upload. Database triggers fill it, whichever process made the change. */
export class SyncOutboxRepository {
  constructor(private readonly database: Database.Database) {}

  countReady(): number {
    return this.count(`NOT ${ACTIVE_ENTRIES}`)
  }

  countWaitingForTimer(): number {
    return this.count(ACTIVE_ENTRIES)
  }

  readBatch(afterChange: number, limit: number): PendingBatch {
    // One read transaction, so every row matches the change number read with it.
    return this.database.transaction((): PendingBatch => {
      const found = this.database.prepare(`
        SELECT table_name, row_id, change_seq FROM sync_outbox WHERE change_seq > ? AND NOT ${ACTIVE_ENTRIES} ORDER BY change_seq LIMIT ?
      `).all(afterChange, limit) as OutboxRow[]
      const entries = new Map<string, OutboxEntry>()
      const rows = new Map<SyncedTableName, SyncRow[]>(SYNCED_TABLE_NAMES.map((name) => [name, []]))
      let next = found.map((row) => this.toEntry(row))
      while (next.length > 0) {
        const added = next.filter((entry) => !entries.has(this.key(entry)))
        for (const entry of added) entries.set(this.key(entry), entry)
        next = this.load(added, rows)
      }
      return { entries: [...entries.values()], rows, cursor: found.at(-1)?.change_seq ?? afterChange, done: found.length < limit }
    })()
  }

  /** Removes uploaded entries, except rows that changed again while they were uploading. */
  complete(entries: readonly OutboxEntry[]): void {
    const remove = this.database.prepare('DELETE FROM sync_outbox WHERE table_name = ? AND row_id = ? AND change_seq = ?')
    this.database.transaction(() => {
      for (const entry of entries) remove.run(entry.tableName, entry.rowId, entry.changeSeq)
    }).immediate()
  }

  enqueueAll(): void {
    this.database.transaction(() => {
      for (const name of SYNCED_TABLE_NAMES) {
        const ids = this.database.prepare(`SELECT id FROM ${name} ORDER BY rowid`).pluck().all() as string[]
        this.enqueueRows(name, ids)
      }
    }).immediate()
  }

  enqueue(tableName: SyncedTableName, rowIds: readonly string[]): void {
    this.database.transaction(() => this.enqueueRows(tableName, rowIds)).immediate()
  }

  queuedIds(tableName: SyncedTableName): Set<string> {
    return new Set(this.database.prepare('SELECT row_id FROM sync_outbox WHERE table_name = ?').pluck().all(tableName) as string[])
  }

  private enqueueRows(tableName: SyncedTableName, rowIds: readonly string[]): void {
    const advance = this.database.prepare('UPDATE sync_sequence SET value = value + 1 WHERE id = 1 RETURNING value').pluck()
    const insert = this.database.prepare(`
      INSERT INTO sync_outbox (table_name, row_id, change_seq) VALUES (?, ?, ?)
      ON CONFLICT (table_name, row_id) DO UPDATE SET change_seq = excluded.change_seq
    `)
    for (const rowId of rowIds) insert.run(tableName, rowId, advance.get())
  }

  /** Adds the rows and returns queued parents they need, so a batch never points at something still waiting. */
  private load(entries: readonly OutboxEntry[], rows: Map<SyncedTableName, SyncRow[]>): OutboxEntry[] {
    const parents = new Map<SyncedTableName, Set<string>>()
    for (const { name, columns } of SYNCED_TABLES) {
      const ids = entries.filter((entry) => entry.tableName === name).map((entry) => entry.rowId)
      if (ids.length === 0) continue
      const selected = this.database.prepare(`
        SELECT ${columns.map((column) => `${localExpression(column)} AS ${column.name}`).join(', ')} FROM ${name}
        WHERE id IN (SELECT value FROM json_each(?))
      `).all(JSON.stringify(ids)) as SyncRow[]
      for (const row of selected) {
        for (const column of columns) {
          if (column.type === 'jsonb') row[column.name] = JSON.parse(String(row[column.name]))
          row[column.name] = storable(row[column.name])
          const parentId = column.references && row[column.name]
          if (column.references && typeof parentId === 'string') {
            parents.set(column.references, (parents.get(column.references) ?? new Set()).add(parentId))
          }
        }
        rows.get(name)?.push(row)
      }
    }
    return [...parents].flatMap(([name, ids]) => (this.database.prepare(`
      SELECT table_name, row_id, change_seq FROM sync_outbox WHERE table_name = ? AND row_id IN (SELECT value FROM json_each(?))
    `).all(syncedTable(name).name, JSON.stringify([...ids])) as OutboxRow[]).map((row) => this.toEntry(row)))
  }

  private count(condition: string): number {
    return this.database.prepare(`SELECT COUNT(*) FROM sync_outbox WHERE ${condition}`).pluck().get() as number
  }

  private key(entry: OutboxEntry): string {
    return `${entry.tableName}:${entry.rowId}`
  }

  private toEntry(row: OutboxRow): OutboxEntry {
    return { tableName: row.table_name, rowId: row.row_id, changeSeq: row.change_seq }
  }
}
