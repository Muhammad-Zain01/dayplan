import type { DatabaseMigration } from './types'

export const settingsMigration: DatabaseMigration = {
  version: 1,
  apply(database) {
    database.exec('CREATE TABLE settings (key TEXT PRIMARY KEY, value BLOB NOT NULL, updated_at TEXT NOT NULL);')
  },
}
