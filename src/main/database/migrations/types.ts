import type Database from 'better-sqlite3'

export interface MigrationContext {
  /** Version found when the app started; 0 for a fresh install. */
  startingVersion: number
}

export interface DatabaseMigration {
  version: number
  apply(database: Database.Database, context: MigrationContext): void
}
