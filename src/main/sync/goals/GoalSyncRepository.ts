import type Database from 'better-sqlite3'
import type { SyncRow } from '../remote/RemoteStore'
import { syncedTable, type SyncedTableName } from '../syncedTables'
import type { GoalSyncRow, ProgressSyncRow } from './goalRows'

interface GoalSyncRows {
  goals: GoalSyncRow
  goal_progress_entries: ProgressSyncRow
}
export type GoalSyncTable = keyof GoalSyncRows & SyncedTableName

const columnNames = (table: GoalSyncTable): string[] => syncedTable(table).columns.map((column) => column.name)

/** Reads and writes whole goal rows, and remembers what both sides had after the last sync. */
export class GoalSyncRepository {
  constructor(private readonly database: Database.Database) {}

  transaction<T>(work: () => T): T {
    return this.database.transaction(work).immediate()
  }

  get<Table extends GoalSyncTable>(table: Table, id: string): GoalSyncRows[Table] | undefined {
    return this.database.prepare(`SELECT ${columnNames(table).join(', ')} FROM ${table} WHERE id = ?`).get(id) as GoalSyncRows[Table] | undefined
  }

  /** Rows that were in Supabase after the last sync. */
  listSynced<Table extends GoalSyncTable>(table: Table): GoalSyncRows[Table][] {
    return this.database.prepare(`SELECT ${columnNames(table).join(', ')} FROM ${table} WHERE id IN (SELECT row_id FROM goal_sync_copies)`).all() as GoalSyncRows[Table][]
  }

  listEntries(goalId: string): ProgressSyncRow[] {
    return this.database.prepare(`SELECT ${columnNames('goal_progress_entries').join(', ')} FROM goal_progress_entries WHERE goal_id = ?`).all(goalId) as ProgressSyncRow[]
  }

  hasWorkspace(workspaceId: string): boolean {
    return this.database.prepare('SELECT 1 FROM workspaces WHERE id = ?').get(workspaceId) !== undefined
  }

  save(table: GoalSyncTable, row: SyncRow): void {
    const names = columnNames(table)
    this.database.prepare(`
      INSERT INTO ${table} (${names.join(', ')}) VALUES (${names.map((name) => `@${name}`).join(', ')})
      ON CONFLICT (id) DO UPDATE SET ${names.filter((name) => name !== 'id').map((name) => `${name} = excluded.${name}`).join(', ')}
    `).run(row)
  }

  syncedContent(id: string): string | undefined {
    return this.database.prepare('SELECT content FROM goal_sync_copies WHERE row_id = ?').pluck().get(id) as string | undefined
  }

  rememberSynced(id: string, content: string): void {
    this.database.prepare(`
      INSERT INTO goal_sync_copies (row_id, content) VALUES (?, ?)
      ON CONFLICT (row_id) DO UPDATE SET content = excluded.content WHERE content <> excluded.content
    `).run(id, content)
  }

  forgetAllSynced(): void {
    this.database.prepare('DELETE FROM goal_sync_copies').run()
  }

  forgetSynced(ids: readonly string[]): void {
    this.database.prepare('DELETE FROM goal_sync_copies WHERE row_id IN (SELECT value FROM json_each(?))').run(JSON.stringify(ids))
  }
}
