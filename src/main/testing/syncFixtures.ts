import { randomUUID } from 'node:crypto'
import { vi } from 'vitest'
import { SettingsRepository } from '../settings/SettingsRepository'
import { GoalSyncRepository } from '../sync/goals/GoalSyncRepository'
import { GoalSyncService } from '../sync/goals/GoalSyncService'
import { SupabaseConnectionService } from '../sync/SupabaseConnectionService'
import { SyncDifferenceService } from '../sync/SyncDifferenceService'
import { SyncOutboxRepository } from '../sync/SyncOutboxRepository'
import { SyncService } from '../sync/SyncService'
import { SyncStateRepository } from '../sync/SyncStateRepository'
import { RemoteSchemaMigrator } from '../sync/remote/RemoteSchemaMigrator'
import type { SqlClient } from '../sync/remote/SqlClient'
import { TaskTemplateRepository } from '../templates/TaskTemplateRepository'
import { GoalFixture, goalDraft } from './goalFixtures'
import { OTHER_WORKSPACE_ID, WORKSPACE_ID } from './testDatabase'
import { FocusSessionRepository } from '../focus/FocusSessionRepository'

export const SECRET_PASSWORD = 'correct-horse-battery'
export const CONNECTION_STRING = `postgresql://postgres.projectref:${SECRET_PASSWORD}@pooler.example.test:5432/postgres`

/** A local database with every kind of record, connected to the given Postgres. */
export class SyncFixture extends GoalFixture {
  online = true
  readonly sessions = new FocusSessionRepository(this.database)
  readonly templates = new TaskTemplateRepository(this.database)
  readonly settings = new SettingsRepository(this.testDatabase.service)
  readonly outbox = new SyncOutboxRepository(this.database)
  readonly state = new SyncStateRepository(this.database)
  readonly schema = new RemoteSchemaMigrator()
  readonly onSynced = vi.fn()
  readonly goalSyncRows = new GoalSyncRepository(this.database)
  readonly goalSync = new GoalSyncService(this.goalSyncRows, this.goals, this.progress, this.outbox, this.onSynced, () => this.now)
  readonly connection: SupabaseConnectionService
  readonly sync: SyncService
  readonly differences: SyncDifferenceService

  constructor(client: SqlClient, batchSize = 500) {
    super()
    this.connection = new SupabaseConnectionService(this.settings, this.state, this.schema, () => client)
    this.sync = new SyncService(this.database, this.connection, this.schema, this.outbox, this.state, this.goalSync, {
      device: { platform: 'test', appVersion: '0.0.0' }, isOnline: () => this.online, batchSize,
    })
    this.differences = new SyncDifferenceService(this.database, this.connection, this.schema, this.outbox, this.state, this.goalSyncRows, 3)
  }

  connect(): this {
    this.connection.save(CONNECTION_STRING)
    return this
  }

  addSession(start: string, minutes: number, workspaceId = WORKSPACE_ID): string {
    const startedAt = new Date(start)
    const session = this.sessions.createSession(workspaceId, 'focus', minutes * 60, startedAt, 'Planning', 'task_123')
    const pausedAt = new Date(startedAt.getTime() + minutes * 20_000)
    this.sessions.pauseSession(session.id, pausedAt)
    this.sessions.resumeSession(session.id, new Date(pausedAt.getTime() + 60_000))
    this.sessions.completeSession(session.id, new Date(startedAt.getTime() + minutes * 60_000 + 60_000))
    return session.id
  }

  addTemplate(name: string, workspaceId = WORKSPACE_ID): string {
    const at = this.now.toISOString()
    const id = randomUUID()
    this.templates.save(workspaceId, { id, name, tasks: [{ content: 'Check inbox', priority: 4 }], createdAt: at, updatedAt: at })
    return id
  }

  /** Fills all eight synced tables. */
  seed(): void {
    this.addSession('2026-12-16T09:00:00.000Z', 25)
    this.addSession('2026-12-17T23:50:00.000Z', 30)
    this.addSession('2026-12-17T14:00:00.000Z', 50, OTHER_WORKSPACE_ID)
    this.addTemplate('Morning')
    this.now = new Date(2026, 11, 11, 12, 0)
    const year = this.service.create(WORKSPACE_ID, goalDraft({ periodType: 'year', title: 'Ship' }))
    const lastWeek = this.service.create(WORKSPACE_ID, goalDraft({ periodStart: '2026-12-07', title: 'Publish', parentGoalId: year.id }))
    this.service.addProgress(WORKSPACE_ID, lastWeek.id, { amount: 1.25, recordedOn: '2026-12-10', note: 'Draft 🎉' })
    this.now = new Date(2026, 11, 18, 12, 0)
    this.reviewService.completeReview(WORKSPACE_ID, { periodType: 'week', periodStart: '2026-12-07', items: [{ goalId: lastWeek.id, outcome: 'not_done', nextAction: 'carry' }] })
    this.service.create(OTHER_WORKSPACE_ID, goalDraft({ title: 'Elsewhere' }))
  }

  localCount(table: string): number {
    return this.database.prepare(`SELECT COUNT(*) FROM ${table}`).pluck().get() as number
  }
}
