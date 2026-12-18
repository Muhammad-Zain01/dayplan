import type { DatabaseMigration } from './types'

/**
 * The new columns stay nullable because SQLite cannot add a required column without a default, and
 * because an older MCP process may still write to the file during an upgrade. Repositories always set them.
 */
export const syncColumnsMigration: DatabaseMigration = {
  version: 6,
  apply(database) {
    database.exec(`
      ALTER TABLE focus_sessions ADD COLUMN updated_at TEXT;
      ALTER TABLE focus_sessions ADD COLUMN deleted_at TEXT;
      ALTER TABLE focus_intervals ADD COLUMN updated_at TEXT;
      ALTER TABLE task_templates ADD COLUMN deleted_at TEXT;
      ALTER TABLE workspaces ADD COLUMN deleted_at TEXT;
      UPDATE focus_sessions SET updated_at = COALESCE(ended_at, last_heartbeat_at, created_at);
      UPDATE focus_intervals SET updated_at = COALESCE(ended_at, started_at);
      CREATE INDEX focus_sessions_workspace_updated ON focus_sessions(workspace_id, updated_at);
    `)
  },
}
