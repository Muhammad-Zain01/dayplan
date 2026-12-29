import type { GoalProgressEntry, PeriodReview, ReadSource, TaskTemplate } from '../../shared/domain'
import type { FocusIntervalRecord } from '../../shared/focusAggregation'
import type { PeriodType } from '../../shared/period'
import type { ReviewHistoryFilter } from '../../shared/reviewSchemas'
import type { GoalRecord } from '../goals/GoalRepository'

/** Local SQLite readers answer directly; Supabase readers answer over the network. */
export type MaybePromise<T> = T | Promise<T>

export interface FocusIntervalReader {
  listIntervals(workspaceId: string, rangeStart: Date, rangeEnd: Date): MaybePromise<FocusIntervalRecord[]>
  countCompletedFocusSessions(workspaceId: string, rangeStart: Date, rangeEnd: Date): MaybePromise<number>
}

export interface GoalReader {
  listByPeriod(workspaceId: string, periodType: PeriodType, periodStart: string): MaybePromise<GoalRecord[]>
  listByDeadline(workspaceId: string, from: string, to: string): MaybePromise<GoalRecord[]>
  listLinked(workspaceId: string, parentIds: readonly string[]): MaybePromise<GoalRecord[]>
  listProgress(workspaceId: string, goalId: string): MaybePromise<GoalProgressEntry[]>
}

export interface ReviewReader {
  listHistory(workspaceId: string, filter: ReviewHistoryFilter): MaybePromise<PeriodReview[]>
}

export interface TemplateReader {
  list(workspaceId: string): MaybePromise<TaskTemplate[]>
}

export interface DataReaders {
  focus: FocusIntervalReader
  goals: GoalReader
  reviews: ReviewReader
  templates: TemplateReader
}

export class ReadSourceSelector {
  constructor(
    private readonly local: DataReaders,
    private readonly remote?: DataReaders,
  ) {}

  for(source: ReadSource): DataReaders {
    if (source === 'local') return this.local
    if (!this.remote) throw new Error('Supabase data is not available here.')
    return this.remote
  }
}
