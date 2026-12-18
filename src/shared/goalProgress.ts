import type { Goal, GoalPace, GoalProgress, GoalWithProgress } from './domain'
import { localDateKey, localDaysBetween, periodEndExclusive, type PeriodType } from './period'

const PACE_TOLERANCE_PERCENT = 10

/** Avoids floating-point leftovers when two-decimal amounts are added or subtracted. */
export function roundAmount(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100
}

/** The share of the period used up by whole days before today: 0 on the first day and 1 once it has ended. */
export function elapsedShare(type: PeriodType, start: string, today: string): number {
  const end = periodEndExclusive(type, start)
  if (today < start) return 0
  if (today >= end) return 1
  return localDaysBetween(start, today).length / localDaysBetween(start, end).length
}

function paceFor(percent: number, expectedPercent: number): GoalPace {
  if (percent >= 100) return 'ahead'
  if (percent > expectedPercent + PACE_TOLERANCE_PERCENT) return 'ahead'
  return percent < expectedPercent - PACE_TOLERANCE_PERCENT ? 'behind' : 'on_track'
}

export function goalProgress(goal: Goal, value: number, today: string): GoalProgress {
  const rounded = roundAmount(value)
  const percent = Math.floor(rounded / goal.targetValue * 100 + 1e-9)
  return {
    value: rounded,
    percent,
    remaining: Math.max(0, roundAmount(goal.targetValue - rounded)),
    isOverdue: goal.status === 'active' && goal.deadline < today,
    pace: paceFor(percent, elapsedShare(goal.periodType, goal.periodStart, today) * 100),
  }
}

export function withProgress(goal: Goal, value: number, parentTitle: string | null, now: Date): GoalWithProgress {
  return { ...goal, parentTitle, progress: goalProgress(goal, value, localDateKey(now)) }
}

/** Active goals first, then the most important, then the earliest deadline. */
export function compareGoals(left: Goal, right: Goal): number {
  return Number(left.status !== 'active') - Number(right.status !== 'active')
    || right.priority - left.priority
    || left.deadline.localeCompare(right.deadline)
    || left.createdAt.localeCompare(right.createdAt)
    || left.id.localeCompare(right.id)
}

/** A parent covers a longer period that overlaps the child's, so a week that spans two months can use either. */
export function canBeParent(parent: Pick<Goal, 'periodType' | 'periodStart'>, child: Pick<Goal, 'periodType' | 'periodStart'>): boolean {
  const rank = { week: 0, month: 1, year: 2 } as const
  if (rank[parent.periodType] <= rank[child.periodType]) return false
  return parent.periodStart < periodEndExclusive(child.periodType, child.periodStart)
    && child.periodStart < periodEndExclusive(parent.periodType, parent.periodStart)
}
