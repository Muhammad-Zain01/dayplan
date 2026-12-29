import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseMigrator } from '../database/DatabaseMigrator'
import { DatabaseService } from '../database/DatabaseService'

export const WORKSPACE_ID = '00000000-0000-4000-8000-000000000001'
export const OTHER_WORKSPACE_ID = '00000000-0000-4000-8000-000000000002'

/** A migrated database in a temporary folder with two extra workspaces. Call `cleanUp` after each test. */
export class TestDatabase {
  private readonly directory = mkdtempSync(join(tmpdir(), 'dayplan-test-'))
  readonly service = new DatabaseService(this.directory)
  readonly database = this.service.database

  constructor() {
    new DatabaseMigrator(this.service).migrate()
    for (const [id, name] of [[WORKSPACE_ID, 'Test workspace'], [OTHER_WORKSPACE_ID, 'Other workspace']] as const) {
      this.database.prepare(`
        INSERT INTO workspaces (id, name, created_at, updated_at, onboarding_completed_at) VALUES (?, ?, ?, ?, ?)
      `).run(id, name, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')
    }
    this.database.prepare('UPDATE app_state SET active_workspace_id = ?, initial_setup_required = 0').run(WORKSPACE_ID)
  }

  cleanUp(): void {
    this.service.close()
    rmSync(this.directory, { recursive: true, force: true })
  }
}
