import type { DatabaseMigration } from './types'

export const goalSyncMigration: DatabaseMigration = {
  version: 11,
  apply(database) {
    database.exec('CREATE TABLE goal_sync_copies (row_id TEXT PRIMARY KEY, content TEXT NOT NULL)')
  },
}
