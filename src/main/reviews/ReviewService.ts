import { randomUUID } from 'node:crypto'
import type Database from 'better-sqlite3'
import type { CompleteReviewInput, DueReview, Goal, GoalStatus, PeriodReview, ReadSource, ReviewDraft, ReviewHistory, ReviewItemInput } from '../../shared/domain'
import { canBeParent, compareGoals, roundAmount, withProgress } from '../../shared/goalProgress'
import { isPeriodAligned, nextPeriodStart, periodEndExclusive, periodLastDay, periodStartFor, PERIOD_TYPES, shiftPeriod, type PeriodType } from '../../shared/period'
import { CompleteReviewInputSchema, ReviewPeriodSchema, type ReviewHistoryFilter } from '../../shared/reviewSchemas'
import { nextUpdatedAt } from '../database/timestamps'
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
        .map(({ goal, progressValue, parentTitle }) => withProgress(goal, progressValue, parentTitle, now))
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
      const reviewItems = records.map((record) => this.finishGoal(record, answers.get(record.goal.id)!, now))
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
    return answers
  }

  private finishGoal({ goal, progressValue }: GoalRecord, answer: ReviewItemInput, now: Date): PeriodReviewItem {
    const reviewedAt = now.toISOString()
    const finalValue = roundAmount(progressValue)
    const carriedGoal = answer.nextAction === 'carry' ? this.carryGoal(goal, finalValue, reviewedAt) : null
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

  private carryGoal(goal: Goal, finalValue: number, createdAt: string): Goal {
    let periodStart = nextPeriodStart(goal.periodType, goal.periodStart)
    // A goal added to a reviewed period would never be reviewed itself, so move on to the next open one.
    while (this.reviews.exists(goal.workspaceId, goal.periodType, periodStart)) periodStart = nextPeriodStart(goal.periodType, periodStart)
    const parent = goal.parentGoalId ? this.goals.get(goal.workspaceId, goal.parentGoalId) : null
    const carried: Goal = {
      ...goal,
      id: randomUUID(),
      periodStart,
      targetValue: Math.max(SMALLEST_TARGET, roundAmount(goal.targetValue - finalValue)),
      deadline: periodLastDay(goal.periodType, periodStart),
      status: 'active',
      completedAt: null,
      parentGoalId: parent && canBeParent(parent.goal, { periodType: goal.periodType, periodStart }) ? parent.goal.id : null,
      carriedFromGoalId: goal.id,
      reviewedAt: null,
      createdAt,
      updatedAt: createdAt,
    }
    this.goals.create(carried)
    return carried
  }
}
