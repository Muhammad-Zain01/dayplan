import { randomUUID } from 'node:crypto'
import type Database from 'better-sqlite3'
import type { CompleteReviewInput, DueReview, Goal, GoalStatus, PeriodReview, ReadSource, ReviewDraft, ReviewHistory, ReviewItemInput } from '../../shared/domain'
import { checklistShares } from '../../shared/checklist'
import { PERCENTAGE_TARGET } from '../../shared/goalKinds'
import { canBeParent, compareGoals, roundAmount, withProgress } from '../../shared/goalProgress'
import { isPeriodAligned, nextPeriodStart, periodEndExclusive, periodLastDay, periodStartFor, PERIOD_TYPES, shiftPeriod, type PeriodType } from '../../shared/period'
import { CompleteReviewInputSchema, ReviewPeriodSchema, type ReviewHistoryFilter } from '../../shared/reviewSchemas'
import { nextUpdatedAt } from '../database/timestamps'
import type { GoalProgressRepository } from '../goals/GoalProgressRepository'
import type { GoalRecord, GoalRepository } from '../goals/GoalRepository'
import type { ReadSourceSelector } from '../sources/ReadSourceSelector'
import type { WorkspaceApplicationService } from '../workspaces/WorkspaceApplicationService'
import type { PeriodReviewItem, PeriodReviewRepository } from './PeriodReviewRepository'

/** How many ended periods can raise the alert. Older ones stay reviewable from the goals history. */
const ALERT_LOOK_BACK: Record<PeriodType, number> = { week: 4, month: 3, year: 1 }
const SMALLEST_TARGET = 0.01

export class ReviewService {
  constructor(
    private readonly database: Database.Database,
    private readonly reviews: PeriodReviewRepository,
    private readonly goals: GoalRepository,
    private readonly progress: GoalProgressRepository,
    private readonly sources: ReadSourceSelector,
    private readonly workspaceService: WorkspaceApplicationService,
    private readonly onChange: () => void = () => undefined,
    private readonly clock: () => Date = () => new Date(),
  ) {}

  /** Reviews to ask for now: weeks, then months, then years, oldest first. */
  getDueReviews(workspaceId: string): DueReview[] {
    this.workspaceService.assertUsableWorkspace(workspaceId)
    return PERIOD_TYPES.flatMap((periodType) => {
      const current = periodStartFor(periodType, this.clock())
      const oldest = shiftPeriod(periodType, current, -ALERT_LOOK_BACK[periodType])
      return this.reviews.listUnreviewed(workspaceId, periodType, current).filter((review) => review.periodStart >= oldest)
    })
  }

  getReviewDraft(workspaceId: string, periodType: PeriodType, periodStart: string): ReviewDraft {
    this.workspaceService.assertUsableWorkspace(workspaceId)
    const records = this.requireReviewable(workspaceId, periodType, periodStart)
    const now = this.clock()
    return {
      periodType,
      periodStart,
      periodEnd: periodEndExclusive(periodType, periodStart),
      goals: records
        .map(({ goal, progressValue, parentTitle, doneItemIds }) => withProgress(goal, progressValue, parentTitle, now, doneItemIds))
        .sort((left, right) => compareGoals({ ...left, status: 'active' }, { ...right, status: 'active' }))
        .map((goal) => ({ goal, suggestedOutcome: goal.progress.value >= goal.targetValue ? 'done' : 'not_done' })),
    }
  }

  completeReview(workspaceId: string, input: CompleteReviewInput): PeriodReview {
    this.workspaceService.assertUsableWorkspace(workspaceId)
    const result = CompleteReviewInputSchema.safeParse(input)
    if (!result.success) throw new Error(result.error.issues[0]?.message ?? 'The review is invalid.')
    const { periodType, periodStart, items } = result.data
    const review = this.database.transaction(() => {
      const records = this.requireReviewable(workspaceId, periodType, periodStart)
      const answers = this.matchAnswers(records, items)
      const now = this.clock()
      const saved: PeriodReview = {
        id: randomUUID(),
        periodType,
        periodStart,
        periodEnd: periodEndExclusive(periodType, periodStart),
        goalsTotal: records.length,
        goalsCompleted: items.filter((item) => item.outcome === 'done').length,
        completedAt: now.toISOString(),
      }
      // Main goals go first, so a supporting goal can follow its main goal into the next period.
      const mainsFirst = [...records].sort((left, right) => Number(left.goal.type === 'supporting') - Number(right.goal.type === 'supporting'))
      const reviewItems = mainsFirst.map((record) => this.finishGoal(record, answers.get(record.goal.id)!, now))
      for (const item of reviewItems) this.moveLinked(workspaceId, item, now)
      this.reviews.create(workspaceId, saved, reviewItems)
      return saved
    }).immediate()
    this.onChange()
    return review
  }

  async listHistory(workspaceId: string, filter: ReviewHistoryFilter, source: ReadSource = 'local'): Promise<ReviewHistory> {
    this.workspaceService.assertUsableWorkspace(workspaceId)
    const reviews = await this.sources.for(source).reviews.listHistory(workspaceId, filter)
    if (source !== 'local') return { reviews, pending: [] }
    const pending = PERIOD_TYPES
      .filter((periodType) => !filter.periodType || filter.periodType === periodType)
      .flatMap((periodType) => this.reviews.listUnreviewed(workspaceId, periodType, periodStartFor(periodType, this.clock())))
      .filter((review) => (!filter.from || review.periodEnd > filter.from) && (!filter.to || review.periodStart < filter.to))
      .sort((left, right) => right.periodStart.localeCompare(left.periodStart))
    return { reviews, pending }
  }

  private requireReviewable(workspaceId: string, periodType: PeriodType, periodStart: string): GoalRecord[] {
    const period = ReviewPeriodSchema.safeParse({ periodType, periodStart })
    if (!period.success || !isPeriodAligned(periodType, periodStart)) throw new Error('Choose a valid period.')
    if (periodStart >= periodStartFor(periodType, this.clock())) throw new Error(`This ${periodType} hasn’t ended yet.`)
    if (this.reviews.exists(workspaceId, periodType, periodStart)) throw new Error(`This ${periodType} has already been reviewed.`)
    const records = this.goals.listByPeriod(workspaceId, periodType, periodStart)
    if (records.length === 0) throw new Error('This period has no goals to review.')
    return records
  }

  private matchAnswers(records: readonly GoalRecord[], items: readonly ReviewItemInput[]): Map<string, ReviewItemInput> {
    const answers = new Map(items.map((item) => [item.goalId, item]))
    const answersEveryGoalOnce = answers.size === items.length && items.length === records.length && records.every(({ goal }) => answers.has(goal.id))
    if (!answersEveryGoalOnce) throw new Error('The goals in this period changed. Open the review again.')
    if (records.some(({ goal }) => goal.type === 'primary' && answers.get(goal.id)?.nextAction === 'drop')) throw new Error('A primary goal can only be done or carried over.')
    return answers
  }

  private finishGoal({ goal, progressValue, doneItemIds }: GoalRecord, answer: ReviewItemInput, now: Date): PeriodReviewItem {
    const reviewedAt = now.toISOString()
    const finalValue = roundAmount(progressValue)
    const carriedGoal = answer.nextAction === 'carry' ? this.carryGoal(goal, finalValue, doneItemIds, reviewedAt) : null
    this.goals.update({
      ...goal,
      status: this.finalStatus(answer, finalValue),
      completedAt: answer.outcome === 'done' ? goal.completedAt ?? reviewedAt : null,
      reviewedAt,
      updatedAt: nextUpdatedAt(goal.updatedAt, now),
    })
    return {
      id: randomUUID(),
      goalId: goal.id,
      finalValue,
      targetValue: goal.targetValue,
      outcome: answer.outcome,
      nextAction: answer.nextAction,
      carriedGoalId: carriedGoal?.id ?? null,
    }
  }

  /** A goal that is let go counts as missed when some progress was made and as dropped when there was none. */
  private finalStatus(answer: ReviewItemInput, finalValue: number): GoalStatus {
    if (answer.outcome === 'done') return 'completed'
    if (answer.nextAction === 'carry') return 'carried'
    return finalValue > 0 ? 'missed' : 'dropped'
  }

  private carryGoal(goal: Goal, finalValue: number, doneItemIds: readonly string[], createdAt: string): Goal {
    let periodStart = nextPeriodStart(goal.periodType, goal.periodStart)
    // A goal added to a reviewed period would never be reviewed itself, so move on to the next open one.
    while (this.reviews.exists(goal.workspaceId, goal.periodType, periodStart)) periodStart = nextPeriodStart(goal.periodType, periodStart)
    const parentId = this.carriedParentId(goal, periodStart)
    const carried: Goal = {
      ...goal,
      ...this.remainingWork(goal, finalValue),
      id: randomUUID(),
      type: goal.type === 'supporting' && !parentId ? 'secondary' : goal.type,
      periodStart,
      deadline: periodLastDay(goal.periodType, periodStart),
      status: 'active',
      completedAt: null,
      parentGoalId: parentId,
      carriedFromGoalId: goal.id,
      reviewedAt: null,
      createdAt,
      updatedAt: createdAt,
    }
    this.goals.create(carried)
    // A percentage carries on from where it stopped, so it starts with that value.
    if (goal.measure === 'percentage' && finalValue > 0) {
      const amount = Math.min(finalValue, PERCENTAGE_TARGET - 1)
      this.progress.add({ id: randomUUID(), goalId: carried.id, itemId: null, amount, note: 'Carried over', recordedOn: periodStart, createdAt })
    }
    if (goal.checklist) this.carryTicks(carried, doneItemIds, createdAt)
    return carried
  }

  /** A checklist keeps its ticks. One that was fully ticked but not done has its last item opened again. */
  private carryTicks(carried: Goal, doneItemIds: readonly string[], createdAt: string): void {
    const items = carried.checklist!
    const kept = doneItemIds.length === items.length ? doneItemIds.slice(0, -1) : doneItemIds
    const shares = checklistShares(items)
    for (const [index, item] of items.entries()) {
      if (kept.includes(item.id)) this.progress.add({ id: randomUUID(), goalId: carried.id, itemId: item.id, amount: shares[index]!, note: 'Carried over', recordedOn: carried.periodStart, createdAt })
    }
  }

  /** A number goal keeps what is left to do, and stages continue from the one that was reached. */
  private remainingWork(goal: Goal, finalValue: number): Pick<Goal, 'targetValue' | 'stages'> {
    if (goal.measure === 'percentage' || goal.measure === 'checklist') return { targetValue: goal.targetValue, stages: null }
    if (goal.measure === 'number') return { targetValue: Math.max(SMALLEST_TARGET, roundAmount(goal.targetValue - finalValue)), stages: null }
    const all = goal.stages ?? []
    const stages = all.slice(Math.min(finalValue, all.length - 2)).map((stage, index) => index === 0 ? { ...stage, date: null } : stage)
    return { targetValue: stages.length - 1, stages }
  }

  /** The goal a carried goal still follows: its copy if it moved on, else itself while it covers the period. */
  private carriedParentId(goal: Goal, periodStart: string): string | null {
    if (!goal.parentGoalId) return null
    const main = this.goals.findContinuation(goal.workspaceId, goal.parentGoalId) ?? this.goals.get(goal.workspaceId, goal.parentGoalId)?.goal
    if (!main || main.status === 'missed' || main.status === 'dropped') return null
    return canBeParent(main, { type: goal.type, periodType: goal.periodType, periodStart }) ? main.id : null
  }

  /**
   * Updates open goals from other periods once the goal they follow is reviewed: they follow a carried
   * goal where it still covers them, and lose the link when it was let go.
   */
  private moveLinked(workspaceId: string, item: PeriodReviewItem, now: Date): void {
    if (item.outcome === 'done') return
    const carried = item.carriedGoalId ? this.goals.get(workspaceId, item.carriedGoalId)?.goal : null
    for (const { goal } of this.goals.listLinked(workspaceId, [item.goalId])) {
      if (goal.reviewedAt) continue
      const follows = carried && canBeParent(carried, goal) ? carried.id : null
      if (carried && !follows) continue
      const type = goal.type === 'supporting' && !follows ? 'secondary' : goal.type
      this.goals.update({ ...goal, type, parentGoalId: follows, updatedAt: nextUpdatedAt(goal.updatedAt, now) })
    }
  }
}
