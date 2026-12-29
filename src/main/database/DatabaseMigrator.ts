import type { DatabaseService } from './DatabaseService'
import { DATABASE_MIGRATIONS } from './migrations'
import type { DatabaseMigration, MigrationContext } from './migrations/types'

export class DatabaseMigrator {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly migrations: readonly DatabaseMigration[] = DATABASE_MIGRATIONS,
  ) {}

  migrate(): void {
    const database = this.databaseService.database
    database.exec('CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL)')
    const startingVersion = this.currentVersion()
    const latestVersion = this.migrations.at(-1)?.version ?? 0
    if (startingVersion > latestVersion) {
      throw new Error('Your Dayplan data was saved by a newer version of the app. Update Dayplan to open it. Nothing was changed.')
    }
    for (const migration of this.migrations) {
      if (migration.version > startingVersion) this.apply(migration, { startingVersion })
    }
  }

  private apply(migration: DatabaseMigration, context: MigrationContext): void {
    const database = this.databaseService.database
    database.transaction(() => {
      // Another Dayplan process may have applied it while this one waited for the write lock.
      if (this.currentVersion() >= migration.version) return
      migration.apply(database, context)
      database.prepare('INSERT INTO schema_migrations(version, applied_at) VALUES (?, ?)')
        .run(migration.version, new Date().toISOString())
    }).immediate()
  }

  private currentVersion(): number {
    const row = this.databaseService.database
      .prepare('SELECT COALESCE(MAX(version), 0) AS version FROM schema_migrations').get() as { version: number }
    return row.version
  }
}
