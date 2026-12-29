import { randomUUID } from 'node:crypto'
import type Database from 'better-sqlite3'
import type { CurrentGoals, Goal, GoalDraft, GoalProgressEntry, GoalWithProgress, ProgressEntryDraft, ReadSource } from '../../shared/domain'
import { checklistShares } from '../../shared/checklist'
import type { ChecklistItem, ChecklistItemDraft, GoalMeasure, GoalStage, GoalType } from '../../shared/goalKinds'
import { canBeParent, compareGoals, withProgress, withReachedStatus } from '../../shared/goalProgress'
import { GoalDraftSchema, PeriodSchema, ProgressEntryDraftSchema } from '../../shared/goalSchemas'
import { isDateInPeriod, isDateKey, localDateKey, periodLastDay, periodStartFor, type PeriodType } from '../../shared/period'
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
    const reader = this.sources.for(source).goals
    const goals = this.present(await reader.listByPeriod(workspaceId, result.data.periodType, result.data.periodStart))
    const linked = this.present(await reader.listLinked(workspaceId, goals.filter((goal) => goal.type !== 'supporting').map((goal) => goal.id)))
    return goals.map((goal) => ({ ...goal, linked: linked.filter((child) => child.parentGoalId === goal.id) }))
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
    this.assertLinks(workspaceId, valid)
    const now = this.clock().toISOString()
    const goal: Goal = {
      ...valid,
      checklist: valid.checklist && identified(valid.checklist, []),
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
      this.assertLinks(workspaceId, valid, goalId)
      this.assertProgressStillFits(goal, valid)
      const checklist = valid.checklist && identified(valid.checklist, goal.checklist ?? [])
      const kept = new Set(checklist?.map((item) => item.id))
      this.progress.removeTicks(goalId, (goal.checklist ?? []).filter((item) => !kept.has(item.id)).map((item) => item.id), this.clock())
      this.saveWithStatus({ ...goal, ...valid, checklist, parentGoalId: valid.parentGoalId ?? null })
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
      const today = localDateKey(now)
      if (goal.measure === 'checklist') throw new Error('Tick an item on this checklist goal instead.')
      if (recordedOn > today) throw new Error('Progress can’t be logged for a future date.')
      // A goal that hasn't started takes what is already done; afterwards entries belong to its period.
      if (goal.periodStart <= today && !isDateInPeriod(goal.periodType, goal.periodStart, recordedOn)) throw new Error(`Choose a date inside the goal’s ${goal.periodType}.`)
      if (goal.measure === 'percentage' && amount > goal.targetValue) throw new Error('Enter a percentage from 1 to 100.')
      if (goal.measure === 'stages' && (!Number.isInteger(amount) || amount > goal.targetValue)) throw new Error('Choose one of this goal’s stages.')
      this.progress.add({ id: randomUUID(), goalId, itemId: null, amount, note: note || null, recordedOn, createdAt: now.toISOString() })
      this.saveWithStatus(goal)
    }).immediate()
    this.onChange()
    return this.requireGoal(workspaceId, goalId)
  }

  removeProgress(workspaceId: string, goalId: string, entryId: string): GoalWithProgress {
    this.workspaceService.assertUsableWorkspace(workspaceId)
    this.database.transaction(() => {
      const { goal } = this.requireEditable(workspaceId, goalId)
      const itemId = this.progress.listByGoal(goalId).find((entry) => entry.id === entryId)?.itemId
      if (!this.progress.softDelete(goalId, entryId, this.clock())) throw new Error('The progress entry could not be found.')
      if (itemId) this.progress.removeTicks(goalId, [itemId], this.clock())
      this.saveWithStatus(goal)
    }).immediate()
    this.onChange()
    return this.requireGoal(workspaceId, goalId)
  }

  /** Ticks or unticks one item of a checklist goal. */
  setChecklistItem(workspaceId: string, goalId: string, itemId: string, done: boolean): GoalWithProgress {
    this.workspaceService.assertUsableWorkspace(workspaceId)
    const now = this.clock()
    this.database.transaction(() => {
      const { goal, doneItemIds } = this.requireEditable(workspaceId, goalId)
      const index = goal.checklist?.findIndex((item) => item.id === itemId) ?? -1
      if (index < 0) throw new Error('The checklist item could not be found.')
      if (doneItemIds.includes(itemId) === done) return
      if (!done) this.progress.removeTicks(goalId, [itemId], now)
      else {
        // A tick after the period ended still belongs to the period.
        const lastDay = periodLastDay(goal.periodType, goal.periodStart)
        const recordedOn = localDateKey(now) < lastDay ? localDateKey(now) : lastDay
        this.progress.add({ id: randomUUID(), goalId, itemId, amount: checklistShares(goal.checklist!)[index]!, note: null, recordedOn, createdAt: now.toISOString() })
      }
      this.saveWithStatus(goal)
    }).immediate()
    this.onChange()
    return this.requireGoal(workspaceId, goalId)
  }

  private saveWithStatus(goal: Goal): void {
    const now = this.clock()
    this.goals.update({ ...withReachedStatus(goal, this.progress.valueByGoal(goal.id, goal.checklist), now), updatedAt: nextUpdatedAt(goal.updatedAt, now) })
  }

  private present(records: readonly GoalRecord[]): GoalWithProgress[] {
    const now = this.clock()
    return records.map(({ goal, progressValue, parentTitle, doneItemIds }) => withProgress(goal, progressValue, parentTitle, now, doneItemIds)).sort(compareGoals)
  }

  private requireGoal(workspaceId: string, goalId: string): GoalWithProgress {
    const record = this.goals.get(workspaceId, goalId)
    if (!record) throw new Error('The goal could not be found.')
    return withProgress(record.goal, record.progressValue, record.parentTitle, this.clock(), record.doneItemIds)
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

  private assertLinks(workspaceId: string, draft: { type: GoalType; parentGoalId?: string | null | undefined; periodType: PeriodType; periodStart: string }, goalId?: string): void {
    const supports = draft.type === 'supporting'
    if (!draft.parentGoalId) {
      if (supports) throw new Error('Choose the goal this one supports.')
      return
    }
    const parent = draft.parentGoalId === goalId ? null : this.goals.get(workspaceId, draft.parentGoalId)
    if (!parent) throw new Error('The goal to follow could not be found.')
    if (parent.goal.type === 'supporting') throw new Error('Choose a primary or secondary goal to follow.')
    if (!canBeParent(parent.goal, draft)) throw new Error(supports ? 'Choose a goal in the same period or a longer one that covers it.' : 'Choose a goal from a longer period that covers this one.')
    if (supports && goalId && this.goals.hasChildren(goalId)) throw new Error('This goal has goals following it, so it can’t become a supporting goal.')
  }

  /** Logged values only mean something for the measure and stages they were logged against. */
  private assertProgressStillFits(goal: Goal, draft: { measure: GoalMeasure; stages: GoalStage[] | null }): void {
    const entries = this.progress.listByGoal(goal.id)
    if (entries.length === 0) return
    if (draft.measure !== goal.measure) throw new Error('This goal has progress, so how it’s measured can’t change.')
    if (goal.measure !== 'stages') return
    const reached = Math.max(...entries.map((entry) => entry.amount))
    const changed = goal.stages?.slice(0, reached + 1).some((stage, index) => draft.stages?.[index]?.name !== stage.name)
    if (changed) throw new Error('Stages you have already reached can’t be changed.')
  }
}

/** Items keep their ID across edits, found by name when none is given, so their ticks stay. */
function identified(items: readonly ChecklistItemDraft[], previous: readonly ChecklistItem[]): ChecklistItem[] {
  const claimed = new Set(items.map((item) => item.id))
  const byName = new Map(previous.filter((item) => !claimed.has(item.id)).map((item) => [item.name.toLowerCase(), item.id]))
  return items.map(({ id, name, weight }) => ({ id: id ?? byName.get(name.toLowerCase()) ?? randomUUID(), name, weight: weight ?? null }))
}
