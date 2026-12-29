import type { GoalConflict, GoalConflictChoice, SupabaseConnectionStatus, SyncDifferenceReport, SyncStatus } from '../../shared/domain'
import type { GoalSyncService } from './goals/GoalSyncService'
import type { SupabaseConnectionService } from './SupabaseConnectionService'
import type { SyncDifferenceService } from './SyncDifferenceService'
import type { SyncScheduler } from './SyncScheduler'
import type { SyncService } from './SyncService'

/** What Settings can ask the backup to do. */
export class SyncApplicationService {
  constructor(
    private readonly connection: SupabaseConnectionService,
    private readonly sync: SyncService,
    private readonly scheduler: SyncScheduler,
    private readonly differences: SyncDifferenceService,
    private readonly goalSync: GoalSyncService,
  ) {}

  getConnectionStatus(): SupabaseConnectionStatus {
    return this.connection.getStatus()
  }

  getStatus(): SyncStatus {
    return this.sync.getStatus()
  }

  /** Saves a valid connection string and starts the first sync. Connection problems show up in the sync status. */
  saveConnection(connectionString: string): SupabaseConnectionStatus {
    this.connection.save(connectionString)
    this.sync.resetConnectionState()
    void this.scheduler.runNow()
    return this.connection.getStatus()
  }

  async testConnection(): Promise<SupabaseConnectionStatus> {
    this.assertConfigured()
    await this.connection.test()
    return this.connection.getStatus()
  }

  disconnect(): SupabaseConnectionStatus {
    this.connection.disconnect()
    this.sync.resetConnectionState()
    return this.connection.getStatus()
  }

  async runNow(): Promise<SyncStatus> {
    this.assertConfigured()
    await this.scheduler.runNow()
    return this.sync.getStatus()
  }

  async confirmProjectUpload(): Promise<SyncStatus> {
    this.assertConfigured()
    this.scheduler.handleOutcome(await this.sync.confirmProjectUpload())
    return this.sync.getStatus()
  }

  checkDifferences(): Promise<SyncDifferenceReport> {
    this.assertConfigured()
    return this.differences.check()
  }

  /** Uploads what Supabase is missing, then checks again. */
  async repairDifferences(): Promise<SyncDifferenceReport> {
    this.assertConfigured()
    await this.differences.queueRepairs()
    await this.scheduler.runNow()
    const { state, error } = this.sync.getStatus()
    if (state === 'offline') throw new Error('You’re offline. The records are queued and will upload when you’re back online.')
    if (state === 'error' && error) throw new Error(error.message)
    return this.differences.check()
  }

  listGoalConflicts(): GoalConflict[] {
    return this.goalSync.listConflicts()
  }

  async resolveGoalConflict(goalId: string, choice: GoalConflictChoice): Promise<SyncStatus> {
    this.goalSync.resolve(goalId, choice)
    this.scheduler.handleOutcome(await this.sync.runAgain())
    return this.sync.getStatus()
  }

  private assertConfigured(): void {
    if (!this.connection.isConfigured()) throw new Error('Connect Supabase in Settings first.')
  }
}
