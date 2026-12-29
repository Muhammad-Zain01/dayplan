import type { GoalConflict, GoalConflictChoice, GoalConflictVersion } from '../../../shared/domain'
import { canBeParent, withReachedStatus } from '../../../shared/goalProgress'
import { parseChecklist, parseStages } from '../../../shared/goalSchemas'
import { nextUpdatedAt } from '../../database/timestamps'
import type { GoalProgressRepository } from '../../goals/GoalProgressRepository'
import type { GoalRepository } from '../../goals/GoalRepository'
import { RemoteStore, type SyncBatch, type SyncRow } from '../remote/RemoteStore'
import type { SqlClient } from '../remote/SqlClient'
import { storable } from '../storable'
import type { SyncedTableName } from '../syncedTables'
import type { SyncOutboxRepository } from '../SyncOutboxRepository'
import { editableFields, goalContent, progressContent, type GoalSyncRow, type ProgressSyncRow } from './goalRows'
import type { GoalSyncRepository, GoalSyncTable } from './GoalSyncRepository'
import { readRemoteGoals, type RemoteGoalRows } from './RemoteGoalRows'
import { decideSync, type SyncDecision } from './syncDecision'

type AnyRow = GoalSyncRow | ProgressSyncRow

interface StoredConflict {
  local: GoalSyncRow
  remote: GoalSyncRow
  remoteEntries: ProgressSyncRow[]
}

export interface GoalPullResult {
  /** Records the upload has to leave alone until the person decides or fixes them. */
  held: ReadonlySet<string>
  /** Records in Supabase that Dayplan can't use. */
  unreadable: number
}

const isNewer = (left: AnyRow, right: AnyRow): boolean => left.updated_at > right.updated_at
const isDeletion = (conflict: StoredConflict): boolean => Boolean(conflict.local.deleted_at) !== Boolean(conflict.remote.deleted_at)
const sameApartFromTime = (left: AnyRow, right: AnyRow): boolean =>
  Object.entries(left).every(([name, value]) => name === 'updated_at' || value === (right as Record<string, unknown>)[name])

/**
 * Brings goal and progress changes from Supabase to this computer before each upload. A goal that changed in
 * both places is held back, untouched on both sides, until the person picks a version.
 */
export class GoalSyncService {
  private conflicts = new Map<string, StoredConflict>()

  constructor(
    private readonly rows: GoalSyncRepository,
    private readonly goals: GoalRepository,
    private readonly progress: GoalProgressRepository,
    private readonly outbox: SyncOutboxRepository,
    private readonly onChange: () => void = () => undefined,
    private readonly clock: () => Date = () => new Date(),
  ) {}

  get conflictCount(): number {
    return this.conflicts.size
  }

  listConflicts(): GoalConflict[] {
    return [...this.conflicts.values()].map(({ local, remote }) => ({
      goalId: local.id,
      title: local.title,
      local: this.describe(local),
      remote: this.describe(remote),
    }))
  }

  /** Remembers the choice. The next sync carries it out, and asks again if the goal changed in the meantime. */
  resolve(goalId: string, choice: GoalConflictChoice): void {
    const conflict = this.conflicts.get(goalId)
    if (!conflict) throw new Error('This goal has nothing left to choose.')
    this.rows.transaction(() => {
      // The side that wasn't chosen counts as the last synced copy, so only the chosen side looks changed.
      this.rows.rememberSynced(goalId, goalContent(choice === 'local' ? conflict.remote : conflict.local))
      if (!isDeletion(conflict)) return
      const replaced = choice === 'local' ? conflict.remoteEntries : this.rows.listEntries(goalId)
      for (const entry of replaced) this.rows.rememberSynced(entry.id, progressContent(entry))
    })
    this.conflicts.delete(goalId)
  }

  /** Call when the connection changes. */
  clearConflicts(): void {
    this.conflicts.clear()
  }

  /** Call when another project becomes the backup. */
  forgetSynced(): void {
    this.rows.forgetAllSynced()
    this.conflicts.clear()
  }

  /** Returns null when the run was cancelled. */
  async pull(client: SqlClient, deviceId: string, isCancelled: () => boolean): Promise<GoalPullResult | null> {
    const remote = await readRemoteGoals(client)
    if (isCancelled()) return null
    if (this.wasEmptied(remote)) {
      this.rows.transaction(() => {
        this.forgetSynced()
        this.outbox.enqueueAll()
      })
      return { held: new Set(), unreadable: 0 }
    }
    await this.restoreRemovedRows(client, deviceId, remote)
    if (isCancelled()) return null
    const { result, changed } = this.rows.transaction(() => this.merge(remote))
    if (changed) this.onChange()
    return result
  }

  recordUploaded(batch: SyncBatch, refused: ReadonlySet<string>): void {
    this.rows.transaction(() => {
      for (const row of (batch.get('goals') ?? []) as readonly GoalSyncRow[]) if (!refused.has(row.id)) this.rows.rememberSynced(row.id, goalContent(row))
      for (const row of (batch.get('goal_progress_entries') ?? []) as readonly ProgressSyncRow[]) if (!refused.has(row.id)) this.rows.rememberSynced(row.id, progressContent(row))
    })
  }

  /** Every goal gone at once means the backup was cleared, not that each goal was deleted. */
  private wasEmptied({ goals }: RemoteGoalRows): boolean {
    if (goals.valid.length > 0 || goals.unreadable.length > 0) return false
    return this.rows.listSynced('goals').filter((goal) => !goal.deleted_at).length > 1
  }

  /** A row removed from Supabase comes back marked as deleted, so it is handled like any other deletion. */
  private async restoreRemovedRows(client: SqlClient, deviceId: string, { goals, entries }: RemoteGoalRows): Promise<void> {
    const now = this.clock().toISOString()
    const removed = <Row extends AnyRow>(synced: Row[], found: { valid: Row[]; unreadable: string[] }): Row[] => {
      const present = new Set([...found.valid.map((row) => row.id), ...found.unreadable])
      return synced.filter((row) => !present.has(row.id)).map((row) => ({ ...storable(row) as Row, deleted_at: now, updated_at: now }))
    }
    const removedGoals = removed(this.rows.listSynced('goals'), goals)
    const known = new Set([...goals.valid.map((goal) => goal.id), ...goals.unreadable, ...removedGoals.map((goal) => goal.id)])
    const link = (id: string | null): string | null => id && known.has(id) ? id : null
    const goalRows = removedGoals.map((goal) => ({ ...goal, parent_goal_id: link(goal.parent_goal_id), carried_from_goal_id: link(goal.carried_from_goal_id) }))
    const entryRows = removed(this.rows.listSynced('goal_progress_entries'), entries).filter((entry) => known.has(entry.goal_id))
    if (goalRows.length + entryRows.length === 0) return
    const batch = new Map<SyncedTableName, SyncRow[]>([['goals', goalRows], ['goal_progress_entries', entryRows]])
    await new RemoteStore(client).upload(batch, deviceId)
    goals.valid.push(...goalRows)
    entries.valid.push(...entryRows)
  }

  private merge(remote: RemoteGoalRows): { result: GoalPullResult; changed: boolean } {
    const held = new Set([...remote.goals.unreadable, ...remote.entries.unreadable])
    const touched = new Set<string>()
    const queued = { goals: this.outbox.queuedIds('goals'), goal_progress_entries: this.outbox.queuedIds('goal_progress_entries') }
    this.conflicts = new Map()
    let changed = false

    const unusable = this.inLinkOrder(remote.goals.valid, (goal) => {
      const local = this.rows.get('goals', goal.id)
      const decision = local ? this.decideGoal(local, goal, queued.goals.has(goal.id)) : 'remote'
      if (local && decision === 'both') {
        this.conflicts.set(goal.id, { local, remote: goal, remoteEntries: remote.entries.valid.filter((entry) => entry.goal_id === goal.id) })
        held.add(goal.id)
        return
      }
      if (local && decision === 'remote' && goal.deleted_at) this.deleteLocally(local)
      if (this.save('goals', local, this.mergeGoal(local, goal, decision), goal)) changed = true
      this.rows.rememberSynced(goal.id, goalContent(goal))
      touched.add(goal.id)
    })
    for (const goal of unusable) held.add(goal.id)

    for (const entry of remote.entries.valid) {
      const goal = this.rows.get('goals', entry.goal_id)
      const conflict = this.conflicts.get(entry.goal_id)
      if (!goal || goal.reviewed_at || (conflict && isDeletion(conflict))) continue
      const local = this.rows.get('goal_progress_entries', entry.id)
      const decision = local ? this.decideEntry(local, entry, queued.goal_progress_entries.has(entry.id)) : 'remote'
      if (this.save('goal_progress_entries', local, local && decision === 'local' ? local : entry, entry)) changed = true
      this.rows.rememberSynced(entry.id, progressContent(entry))
      touched.add(entry.goal_id)
      if (local) touched.add(local.goal_id)
    }
    for (const [goalId, conflict] of this.conflicts) if (isDeletion(conflict)) for (const entry of this.rows.listEntries(goalId)) held.add(entry.id)

    for (const goalId of touched) if (this.refreshStatus(goalId)) changed = true
    return { result: { held, unreadable: remote.goals.unreadable.length + remote.entries.unreadable.length + unusable.length }, changed }
  }

  /** Handles goals after the goals they link to. Returns the ones that can't be used on this computer. */
  private inLinkOrder(goals: readonly GoalSyncRow[], handle: (goal: GoalSyncRow) => void): GoalSyncRow[] {
    // Workspaces of another computer in the same project don't belong here.
    let waiting = goals.filter((goal) => this.rows.get('goals', goal.id) || this.rows.hasWorkspace(goal.workspace_id))
    for (;;) {
      const next = waiting.filter((goal) => !this.fitsHere(goal))
      for (const goal of waiting) if (!next.includes(goal)) handle(goal)
      if (next.length === waiting.length || next.length === 0) return next
      waiting = next
    }
  }

  private fitsHere(goal: GoalSyncRow): boolean {
    const local = this.rows.get('goals', goal.id)
    if (local && local.workspace_id !== goal.workspace_id) return false
    const linked = (id: string | null): GoalSyncRow | null | undefined => id ? this.rows.get('goals', id) : null
    const parent = linked(goal.parent_goal_id)
    const previous = linked(goal.carried_from_goal_id)
    if (parent === undefined || previous === undefined) return false
    if (goal.deleted_at || !parent) return true
    return parent.workspace_id === goal.workspace_id
      && canBeParent({ periodType: parent.period_type, periodStart: parent.period_start }, { type: goal.goal_type, periodType: goal.period_type, periodStart: goal.period_start })
  }

  private decideGoal(local: GoalSyncRow, remote: GoalSyncRow, queued: boolean): SyncDecision {
    // Reviewed goals are read-only, so their local version always stands.
    if (local.reviewed_at && (!remote.reviewed_at || goalContent(local) !== goalContent(remote))) return 'local'
    return decideSync({ synced: this.rows.syncedContent(local.id), local: goalContent(local), remote: goalContent(remote), localIsNewer: isNewer(local, remote), queued })
  }

  /** Progress never asks: entries only get added or removed, so the latest change wins. */
  private decideEntry(local: ProgressSyncRow, remote: ProgressSyncRow, queued: boolean): SyncDecision {
    const localIsNewer = isNewer(local, remote)
    const decision = decideSync({ synced: this.rows.syncedContent(local.id), local: progressContent(local), remote: progressContent(remote), localIsNewer, queued })
    return decision === 'both' || decision === 'same' ? (localIsNewer ? 'local' : 'remote') : decision
  }

  private mergeGoal(local: GoalSyncRow | undefined, remote: GoalSyncRow, decision: SyncDecision): GoalSyncRow {
    if (!local) return remote
    if (decision === 'local') return local
    const newest = isNewer(local, remote) ? local : remote
    return decision === 'same' ? newest : { ...newest, ...editableFields(remote) }
  }

  /** Writes the merged row and leaves it queued only when Supabase still needs it. Returns whether local data changed. */
  private save(table: GoalSyncTable, local: AnyRow | undefined, merged: AnyRow, remote: AnyRow): boolean {
    const matchesRemote = sameApartFromTime(merged, remote)
    const changed = !local || !sameApartFromTime(merged, local)
    const updatedAt = matchesRemote ? remote.updated_at
      : changed || !isNewer(merged, remote) ? nextUpdatedAt(isNewer(merged, remote) ? merged.updated_at : remote.updated_at, this.clock())
        : merged.updated_at
    if (changed || local.updated_at !== updatedAt) this.rows.save(table, { ...merged, updated_at: updatedAt })
    if (matchesRemote) this.outbox.remove(table, remote.id)
    else this.outbox.enqueue(table, [remote.id])
    return changed
  }

  /** Also removes the goal's progress and unlinks goals that support it, as deleting it in the app does. */
  private deleteLocally(local: GoalSyncRow): void {
    const record = this.goals.get(local.workspace_id, local.id)
    if (record) this.goals.softDelete(record.goal, this.clock())
  }

  /** Progress from the other side can complete a goal or open it again. */
  private refreshStatus(goalId: string): boolean {
    const row = this.rows.get('goals', goalId)
    const record = row && this.goals.get(row.workspace_id, goalId)
    if (!record || record.goal.reviewedAt) return false
    const now = this.clock()
    const next = withReachedStatus(record.goal, record.progressValue, now)
    if (next.status === record.goal.status && next.completedAt === record.goal.completedAt) return false
    this.goals.update({ ...next, updatedAt: nextUpdatedAt(record.goal.updatedAt, now) })
    return true
  }

  private describe(row: GoalSyncRow): GoalConflictVersion {
    return {
      deleted: row.deleted_at !== null,
      title: row.title,
      targetValue: row.target_value,
      unit: row.unit,
      type: row.goal_type,
      measure: row.measure,
      stages: parseStages(row.stages),
      checklist: parseChecklist(row.checklist),
      deadline: row.deadline,
      periodType: row.period_type,
      periodStart: row.period_start,
      parentTitle: row.parent_goal_id ? this.rows.get('goals', row.parent_goal_id)?.title ?? null : null,
    }
  }
}
