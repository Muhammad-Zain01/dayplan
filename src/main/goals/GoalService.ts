import { randomUUID } from 'node:crypto'
import type Database from 'better-sqlite3'
import type { CurrentGoals, Goal, GoalDraft, GoalProgressEntry, GoalWithProgress, ProgressEntryDraft, ReadSource } from '../../shared/domain'
import { canBeParent, compareGoals, withProgress } from '../../shared/goalProgress'
import { GoalDraftSchema, PeriodSchema, ProgressEntryDraftSchema } from '../../shared/goalSchemas'
import { isDateInPeriod, isDateKey, localDateKey, periodStartFor, type PeriodType } from '../../shared/period'
import { nextUpdatedAt } from '../database/timestamps'
import type { ReadSourceSelector } from '../sources/ReadSourceSelector'
import type { WorkspaceApplicationService } from '../workspaces/WorkspaceApplicationService'
import type { GoalProgressRepository } from './GoalProgressRepository'
import type { GoalRecord, GoalRepository } from './GoalRepository'

export class GoalService {
  constructor(
    private readonly database: Database.Database,
    private readonly goals: GoalRepository,
    private readonly progress: GoalProgressRepository,
    private readonly sources: ReadSourceSelector,
    private readonly workspaceService: WorkspaceApplicationService,
    private readonly onChange: () => void = () => undefined,
    private readonly clock: () => Date = () => new Date(),
  ) {}

  async list(workspaceId: string, period: { periodType: PeriodType; periodStart: string }, source: ReadSource = 'local'): Promise<GoalWithProgress[]> {
    this.workspaceService.assertUsableWorkspace(workspaceId)
    const result = PeriodSchema.safeParse(period)
    if (!result.success) throw new Error(result.error.issues[0]?.message ?? 'Choose a valid period.')
    return this.present(await this.sources.for(source).goals.listByPeriod(workspaceId, result.data.periodType, result.data.periodStart))
  }

  async listCurrent(workspaceId: string, source: ReadSource = 'local'): Promise<CurrentGoals> {
    const today = this.clock()
    const listFor = (periodType: PeriodType): Promise<GoalWithProgress[]> =>
      this.list(workspaceId, { periodType, periodStart: periodStartFor(periodType, today) }, source)
    const [week, month, year] = await Promise.all([listFor('week'), listFor('month'), listFor('year')])
    return { week, month, year }
  }

  async listDeadlines(workspaceId: string, range: { from: string; to: string }, source: ReadSource = 'local'): Promise<GoalWithProgress[]> {
    this.workspaceService.assertUsableWorkspace(workspaceId)
    if (!isDateKey(range.from) || !isDateKey(range.to) || range.from >= range.to) throw new Error('Choose a valid date range.')
    return this.present(await this.sources.for(source).goals.listByDeadline(workspaceId, range.from, range.to))
  }

  async listProgress(workspaceId: string, goalId: string, source: ReadSource = 'local'): Promise<GoalProgressEntry[]> {
    this.workspaceService.assertUsableWorkspace(workspaceId)
    return this.sources.for(source).goals.listProgress(workspaceId, goalId)
  }

  get(workspaceId: string, goalId: string): GoalWithProgress {
    this.workspaceService.assertUsableWorkspace(workspaceId)
    return this.requireGoal(workspaceId, goalId)
  }

  create(workspaceId: string, draft: GoalDraft): GoalWithProgress {
    this.workspaceService.assertUsableWorkspace(workspaceId)
    const valid = this.validateDraft(draft)
    this.assertCurrentOrFuture(valid)
    this.assertParent(workspaceId, valid)
    const now = this.clock().toISOString()
    const goal: Goal = {
      ...valid,
      id: randomUUID(),
      workspaceId,
      status: 'active',
      completedAt: null,
      parentGoalId: valid.parentGoalId ?? null,
      carriedFromGoalId: null,
      reviewedAt: null,
      createdAt: now,
      updatedAt: now,
    }
    this.goals.create(goal)
    this.onChange()
    return this.requireGoal(workspaceId, goal.id)
  }

  update(workspaceId: string, goalId: string, draft: GoalDraft): GoalWithProgress {
    this.workspaceService.assertUsableWorkspace(workspaceId)
    const valid = this.validateDraft(draft)
    this.database.transaction(() => {
      const { goal } = this.requireEditable(workspaceId, goalId)
      const periodChanged = valid.periodType !== goal.periodType || valid.periodStart !== goal.periodStart
      if (periodChanged) {
        this.assertCurrentOrFuture(valid)
        if (this.progress.listByGoal(goalId).length > 0 || this.goals.hasChildren(goalId)) {
          throw new Error('This goal already has progress or linked goals, so its period can’t change.')
        }
      }
      this.assertParent(workspaceId, valid, goalId)
      this.saveWithStatus({ ...goal, ...valid, parentGoalId: valid.parentGoalId ?? null })
    }).immediate()
    this.onChange()
    return this.requireGoal(workspaceId, goalId)
  }

  delete(workspaceId: string, goalId: string): void {
    this.workspaceService.assertUsableWorkspace(workspaceId)
    this.goals.softDelete(this.requireEditable(workspaceId, goalId).goal, this.clock())
    this.onChange()
  }

  addProgress(workspaceId: string, goalId: string, draft: ProgressEntryDraft): GoalWithProgress {
    this.workspaceService.assertUsableWorkspace(workspaceId)
    const result = ProgressEntryDraftSchema.safeParse(draft)
    if (!result.success) throw new Error(result.error.issues[0]?.message ?? 'The progress entry is invalid.')
    const { amount, note, recordedOn } = result.data
    const now = this.clock()
    this.database.transaction(() => {
      const { goal } = this.requireEditable(workspaceId, goalId)
      if (recordedOn > localDateKey(now)) throw new Error('Progress can’t be logged for a future date.')
      if (!isDateInPeriod(goal.periodType, goal.periodStart, recordedOn)) throw new Error(`Choose a date inside the goal’s ${goal.periodType}.`)
      this.progress.add({ id: randomUUID(), goalId, amount, note: note || null, recordedOn, createdAt: now.toISOString() })
      this.saveWithStatus(goal)
    }).immediate()
    this.onChange()
    return this.requireGoal(workspaceId, goalId)
  }

  removeProgress(workspaceId: string, goalId: string, entryId: string): GoalWithProgress {
    this.workspaceService.assertUsableWorkspace(workspaceId)
    this.database.transaction(() => {
      const { goal } = this.requireEditable(workspaceId, goalId)
      if (!this.progress.softDelete(goalId, entryId, this.clock())) throw new Error('The progress entry could not be found.')
      this.saveWithStatus(goal)
    }).immediate()
    this.onChange()
    return this.requireGoal(workspaceId, goalId)
  }

  /** Completes a goal as soon as its progress reaches the target and reopens it if the total drops again. */
  private saveWithStatus(goal: Goal): void {
    const reached = this.progress.totalByGoal(goal.id) >= goal.targetValue
    const now = this.clock()
    this.goals.update({
      ...goal,
      status: reached ? 'completed' : 'active',
      completedAt: reached ? goal.completedAt ?? now.toISOString() : null,
      updatedAt: nextUpdatedAt(goal.updatedAt, now),
    })
  }

  private present(records: readonly GoalRecord[]): GoalWithProgress[] {
    const now = this.clock()
    return records.map(({ goal, progressValue, parentTitle }) => withProgress(goal, progressValue, parentTitle, now)).sort(compareGoals)
  }

  private requireGoal(workspaceId: string, goalId: string): GoalWithProgress {
    const record = this.goals.get(workspaceId, goalId)
    if (!record) throw new Error('The goal could not be found.')
    return withProgress(record.goal, record.progressValue, record.parentTitle, this.clock())
  }

  private requireEditable(workspaceId: string, goalId: string): GoalRecord {
    const record = this.goals.get(workspaceId, goalId)
    if (!record) throw new Error('The goal could not be found.')
    if (record.goal.reviewedAt) throw new Error('This goal was reviewed and can’t be changed.')
    return record
  }

  private validateDraft(draft: GoalDraft) {
    const result = GoalDraftSchema.safeParse(draft)
    if (!result.success) throw new Error(result.error.issues[0]?.message ?? 'The goal is invalid.')
    return result.data
  }

  private assertCurrentOrFuture(period: { periodType: PeriodType; periodStart: string }): void {
    if (period.periodStart < periodStartFor(period.periodType, this.clock())) throw new Error(`Choose the current ${period.periodType} or a later one.`)
  }

  private assertParent(workspaceId: string, draft: GoalDraft, goalId?: string): void {
    if (!draft.parentGoalId) return
    const parent = draft.parentGoalId === goalId ? null : this.goals.get(workspaceId, draft.parentGoalId)
    if (!parent) throw new Error('The parent goal could not be found.')
    if (!canBeParent(parent.goal, draft)) {
      throw new Error(draft.periodType === 'year' ? 'A yearly goal can’t have a parent goal.' : 'Choose a parent goal with a longer period that covers this one.')
    }
  }
}
