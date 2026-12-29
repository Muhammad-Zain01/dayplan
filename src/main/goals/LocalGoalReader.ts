import type { GoalProgressEntry } from '../../shared/domain'
import type { PeriodType } from '../../shared/period'
import type { GoalReader } from '../sources/ReadSourceSelector'
import type { GoalProgressRepository } from './GoalProgressRepository'
import type { GoalRecord, GoalRepository } from './GoalRepository'

export class LocalGoalReader implements GoalReader {
  constructor(
    private readonly goals: GoalRepository,
    private readonly progress: GoalProgressRepository,
  ) {}

  listByPeriod(workspaceId: string, periodType: PeriodType, periodStart: string): GoalRecord[] {
    return this.goals.listByPeriod(workspaceId, periodType, periodStart)
  }

  listByDeadline(workspaceId: string, from: string, to: string): GoalRecord[] {
    return this.goals.listByDeadline(workspaceId, from, to)
  }

  listLinked(workspaceId: string, parentIds: readonly string[]): GoalRecord[] {
    return this.goals.listLinked(workspaceId, parentIds)
  }

  listProgress(workspaceId: string, goalId: string): GoalProgressEntry[] {
    return this.goals.get(workspaceId, goalId) ? this.progress.listByGoal(goalId) : []
  }
}
