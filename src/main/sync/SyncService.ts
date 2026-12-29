import { randomUUID } from 'node:crypto'
import type Database from 'better-sqlite3'
import type { SyncErrorCode, SyncRunResult, SyncState, SyncStatus } from '../../shared/domain'
import type { GoalPullResult, GoalSyncService } from './goals/GoalSyncService'
import type { DeviceInfo } from './remote/RemoteStore'
import { RemoteStore } from './remote/RemoteStore'
import { syncErrorMessage, toRemoteError } from './remote/RemoteError'
import type { RemoteSchemaMigrator } from './remote/RemoteSchemaMigrator'
import type { SqlClient } from './remote/SqlClient'
import type { SupabaseConnectionService } from './SupabaseConnectionService'
import type { SyncOutboxRepository } from './SyncOutboxRepository'
import type { SyncStateRepository } from './SyncStateRepository'
import type { SyncedTableName } from './syncedTables'

const BATCH_SIZE = 500
const TWO_WAY_TABLES: ReadonlySet<SyncedTableName> = new Set(['goals', 'goal_progress_entries'])

export type SyncOutcome = 'completed' | 'failed' | 'offline' | 'needs_confirmation' | 'not_configured' | 'stopped'

interface SyncRun {
  /** Set when the app quits or the connection changes. The run then leaves local data alone. */
  cancelled: boolean
  outcome: Promise<SyncOutcome>
}

export interface SyncServiceOptions {
  device: Omit<DeviceInfo, 'id'>
  isOnline: () => boolean
  clock?: () => Date
  batchSize?: number
}

/** Runs one sync at a time: goals come in from Supabase first, then queued local changes go up. */
export class SyncService {
  private readonly listeners = new Set<(status: SyncStatus) => void>()
  private currentRun: SyncRun | null = null
  private confirmationNeeded = false
  private offline = false
  private lastRun: SyncRunResult | null = null
  private unreadableRecords = 0
  private stopped = false

  constructor(
    private readonly database: Database.Database,
    private readonly connection: SupabaseConnectionService,
    private readonly schema: RemoteSchemaMigrator,
    private readonly outbox: SyncOutboxRepository,
    private readonly state: SyncStateRepository,
    private readonly goalSync: GoalSyncService,
    private readonly options: SyncServiceOptions,
  ) {}

  getStatus(): SyncStatus {
    const { lastErrorCode, lastSuccessAt } = this.state.get()
    return {
      state: this.currentState(lastErrorCode),
      pendingChanges: this.outbox.countReady(),
      lastSuccessAt,
      error: lastErrorCode ? { code: lastErrorCode, message: syncErrorMessage(lastErrorCode) } : null,
      lastRun: this.lastRun,
      goalConflicts: this.goalSync.conflictCount,
      unreadableRecords: this.unreadableRecords,
    }
  }

  subscribe(listener: (status: SyncStatus) => void): () => void {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  publishStatus(): void {
    if (this.stopped) return
    const status = this.getStatus()
    for (const listener of this.listeners) listener(status)
  }

  reportUnreadableRecords(count: number): void {
    if (count === this.unreadableRecords) return
    this.unreadableRecords = count
    this.publishStatus()
  }

  /** Runs one sync. A call made during a run joins it, so two uploads never overlap. */
  run(): Promise<SyncOutcome> {
    return this.currentRun?.outcome ?? this.start(false)
  }

  /** Runs a sync that starts after this call, so it sees everything saved until now. */
  async runAgain(): Promise<SyncOutcome> {
    if (this.currentRun) await this.currentRun.outcome
    return this.run()
  }

  /** The person agreed to keep this computer's backup in a project that already holds one. */
  async confirmProjectUpload(): Promise<SyncOutcome> {
    if (this.currentRun) await this.currentRun.outcome
    return this.start(true)
  }

  /** Call after the connection was replaced or removed. */
  resetConnectionState(): void {
    this.cancelRun()
    this.confirmationNeeded = false
    this.offline = false
    this.lastRun = null
    this.unreadableRecords = 0
    this.goalSync.clearConflicts()
    this.publishStatus()
  }

  /** An interrupted upload is rolled back by Supabase, and its changes stay queued for the next launch. */
  stop(): void {
    this.stopped = true
    this.cancelRun()
    this.listeners.clear()
  }

  private cancelRun(): void {
    if (this.currentRun) this.currentRun.cancelled = true
    this.currentRun = null
  }

  private start(adoptProject: boolean): Promise<SyncOutcome> {
    if (this.stopped) return Promise.resolve('stopped')
    const run: SyncRun = { cancelled: false, outcome: Promise.resolve('stopped') }
    this.currentRun = run
    run.outcome = this.execute(run, adoptProject).finally(() => {
      if (this.currentRun !== run) return
      this.currentRun = null
      this.publishStatus()
    })
    this.publishStatus()
    return run.outcome
  }

  private async execute(run: SyncRun, adoptProject: boolean): Promise<SyncOutcome> {
    if (!this.connection.isConfigured()) return 'not_configured'
    this.offline = !this.options.isOnline()
    if (this.offline) return 'offline'

    const startedAt = this.now()
    this.state.recordAttempt(startedAt)
    try {
      const client = this.connection.getClient()
      if (!await this.prepareProject(run, client, adoptProject)) return run.cancelled ? 'stopped' : 'needs_confirmation'
      const pulled = await this.goalSync.pull(client, this.state.get().deviceId, () => run.cancelled)
      if (!pulled) return 'stopped'
      const result = await this.upload(run, client, startedAt, pulled)
      if (!result) return 'stopped'
      this.lastRun = result
      this.state.recordSuccess(this.now())
      return 'completed'
    } catch (error) {
      if (run.cancelled) return 'stopped'
      this.state.recordFailure(toRemoteError(error).code)
      return 'failed'
    }
  }

  /** Returns false when the run was cancelled or the person has to confirm the project first. */
  private async prepareProject(run: SyncRun, client: SqlClient, adoptProject: boolean): Promise<boolean> {
    const remote = await this.schema.inspect(client)
    if (run.cancelled) return false
    const knownMarker = this.state.get().projectMarker
    let marker = remote.marker
    if (!marker) {
      // Remembered before the project is created, so a crash in between can't make our own backup look foreign.
      marker = randomUUID()
      this.queueEverythingFor(marker, remote.schemaVersion)
    } else if (marker !== knownMarker) {
      this.confirmationNeeded = !adoptProject
      if (!adoptProject) return false
      this.queueEverythingFor(marker, remote.schemaVersion)
    }
    if (!remote.marker || remote.schemaVersion < this.schema.latestVersion) {
      const migrated = await this.schema.migrate(client, marker)
      if (run.cancelled) return false
      this.state.recordSchemaVersion(migrated.schemaVersion)
      // Another computer set the project up at the same moment.
      if (migrated.marker !== marker) {
        this.confirmationNeeded = true
        return false
      }
    }
    this.confirmationNeeded = false
    return true
  }

  private queueEverythingFor(marker: string, schemaVersion: number): void {
    this.database.transaction(() => {
      this.outbox.enqueueAll()
      this.goalSync.forgetSynced()
      this.state.adoptProject(marker, schemaVersion)
    }).immediate()
  }

  private async upload(run: SyncRun, client: SqlClient, startedAt: Date, { held, unreadable }: GoalPullResult): Promise<SyncRunResult | null> {
    const store = new RemoteStore(client)
    const device = { id: this.state.get().deviceId, ...this.options.device }
    const batchSize = this.options.batchSize ?? BATCH_SIZE
    const uploaded: Record<string, number> = {}
    let conflicts = 0
    let cursor = 0
    let done = false
    while (!done) {
      const batch = this.outbox.readBatch(cursor, batchSize, held)
      if (batch.entries.length > 0) {
        const { uploaded: counts, refused } = await store.upload(batch.rows, device.id)
        if (run.cancelled) return null
        // A goal that changed in Supabase during this run stays queued. The next run compares it again.
        const retried = batch.entries.filter((entry) => refused.has(entry.rowId) && TWO_WAY_TABLES.has(entry.tableName))
        this.outbox.complete(batch.entries.filter((entry) => !retried.includes(entry)))
        this.goalSync.recordUploaded(batch.rows, refused)
        conflicts += refused.size - retried.length
        for (const [table, count] of Object.entries(counts)) uploaded[table] = (uploaded[table] ?? 0) + count
        this.publishStatus()
      }
      cursor = batch.cursor
      done = batch.done
    }
    await store.recordDevice(device)
    if (run.cancelled) return null
    return {
      uploaded,
      skippedActive: this.outbox.countWaitingForTimer(),
      conflicts,
      unreadableGoals: unreadable,
      remaining: this.outbox.countReady(),
      durationMs: this.now().getTime() - startedAt.getTime(),
    }
  }

  private currentState(lastErrorCode: SyncErrorCode | null): SyncState {
    if (!this.connection.isConfigured()) return 'not_configured'
    if (this.currentRun) return 'syncing'
    if (this.confirmationNeeded) return 'needs_confirmation'
    if (this.offline) return 'offline'
    return lastErrorCode ? 'error' : 'idle'
  }

  private now(): Date {
    return this.options.clock?.() ?? new Date()
  }
}
