import type Database from 'better-sqlite3'
import type { SyncErrorCode } from '../../shared/domain'

export interface SyncStateRecord {
  deviceId: string
  projectMarker: string | null
  initialSyncCompletedAt: string | null
  lastSuccessAt: string | null
  lastErrorCode: SyncErrorCode | null
  connectionTestedAt: string | null
  consecutiveFailures: number
}

interface SyncStateRow {
  device_id: string
  project_marker: string | null
  initial_sync_completed_at: string | null
  last_success_at: string | null
  last_error_code: SyncErrorCode | null
  connection_tested_at: string | null
  consecutive_failures: number
}

export class SyncStateRepository {
  constructor(private readonly database: Database.Database) {}

  get(): SyncStateRecord {
    const row = this.database.prepare(`
      SELECT device_id, project_marker, initial_sync_completed_at, last_success_at, last_error_code, connection_tested_at, consecutive_failures
      FROM sync_state WHERE id = 1
    `).get() as SyncStateRow
    return {
      deviceId: row.device_id,
      projectMarker: row.project_marker,
      initialSyncCompletedAt: row.initial_sync_completed_at,
      lastSuccessAt: row.last_success_at,
      lastErrorCode: row.last_error_code,
      connectionTestedAt: row.connection_tested_at,
      consecutiveFailures: row.consecutive_failures,
    }
  }

  recordAttempt(at: Date): void {
    this.database.prepare('UPDATE sync_state SET last_attempt_at = ? WHERE id = 1').run(at.toISOString())
  }

  recordSuccess(at: Date): void {
    this.database.prepare(`
      UPDATE sync_state SET last_success_at = @at, initial_sync_completed_at = COALESCE(initial_sync_completed_at, @at),
        last_error_code = NULL, consecutive_failures = 0 WHERE id = 1
    `).run({ at: at.toISOString() })
  }

  recordFailure(code: SyncErrorCode): void {
    this.database.prepare('UPDATE sync_state SET last_error_code = ?, consecutive_failures = consecutive_failures + 1 WHERE id = 1').run(code)
  }

  recordConnectionTest(at: Date): void {
    this.database.prepare('UPDATE sync_state SET connection_tested_at = ? WHERE id = 1').run(at.toISOString())
  }

  /** Remembers which project holds the backup. Past results described another project, so they are cleared. */
  adoptProject(marker: string, schemaVersion: number): void {
    this.database.prepare(`
      UPDATE sync_state SET project_marker = ?, remote_schema_version = ?, initial_sync_completed_at = NULL, last_success_at = NULL WHERE id = 1
    `).run(marker, schemaVersion)
  }

  recordSchemaVersion(schemaVersion: number): void {
    this.database.prepare('UPDATE sync_state SET remote_schema_version = ? WHERE id = 1').run(schemaVersion)
  }

  /** Keeps the project marker so reconnecting to the same project doesn't ask again. */
  clearConnection(): void {
    this.database.prepare('UPDATE sync_state SET last_error_code = NULL, consecutive_failures = 0, connection_tested_at = NULL WHERE id = 1').run()
  }
}
