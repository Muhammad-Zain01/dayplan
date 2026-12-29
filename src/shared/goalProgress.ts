import type { Goal, GoalPace, GoalProgress, GoalWithProgress } from './domain'
import type { GoalStage, GoalType } from './goalKinds'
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

/** Compares the reached stage with the dated ones. Without dates there is nothing to compare. */
function stagePace(stages: readonly GoalStage[], reached: number, today: string): GoalPace | null {
  const dated = stages.flatMap((stage, index) => index > 0 && stage.date ? [{ index, date: stage.date }] : [])
  if (dated.length === 0) return null
  const due = dated.filter((stage) => stage.date < today).at(-1)?.index ?? 0
  if (reached < due) return 'behind'
  const next = dated.find((stage) => stage.date >= today && stage.index > due)
  return reached >= stages.length - 1 || (next && reached >= next.index) ? 'ahead' : 'on_track'
}

function goalPace(goal: Goal, value: number, percent: number, today: string): GoalPace | null {
  if (goal.measure === 'stages') return goal.stages && stagePace(goal.stages, value, today)
  // A carried percentage or checklist starts where the last one stopped, so the time used says nothing about it.
  if ((goal.measure === 'percentage' || goal.measure === 'checklist') && goal.carriedFromGoalId) return null
  return paceFor(percent, elapsedShare(goal.periodType, goal.periodStart, today) * 100)
}

export function goalProgress(goal: Goal, value: number, today: string, doneItemIds: readonly string[] = []): GoalProgress {
  const rounded = roundAmount(value)
  const percent = Math.floor(rounded / goal.targetValue * 100 + 1e-9)
  return {
    value: rounded,
    percent,
    remaining: Math.max(0, roundAmount(goal.targetValue - rounded)),
    isOverdue: goal.status === 'active' && goal.deadline < today,
    pace: goalPace(goal, rounded, percent, today),
    doneItemIds: [...doneItemIds],
  }
}

export function withProgress(goal: Goal, value: number, parentTitle: string | null, now: Date, doneItemIds: readonly string[] = []): GoalWithProgress {
  return { ...goal, parentTitle, linked: [], progress: goalProgress(goal, value, localDateKey(now), doneItemIds) }
}

/** Completes a goal as soon as its progress reaches the target and reopens it if the total drops again. */
export function withReachedStatus(goal: Goal, total: number, now: Date): Goal {
  const reached = total >= goal.targetValue
  return { ...goal, status: reached ? 'completed' : 'active', completedAt: reached ? goal.completedAt ?? now.toISOString() : null }
}

const TYPE_ORDER: Record<GoalType, number> = { primary: 0, secondary: 1, supporting: 2 }

/** Active goals first, then primary before secondary and supporting, then the earliest deadline. */
export function compareGoals(left: Goal, right: Goal): number {
  return Number(left.status !== 'active') - Number(right.status !== 'active')
    || TYPE_ORDER[left.type] - TYPE_ORDER[right.type]
    || left.deadline.localeCompare(right.deadline)
    || left.createdAt.localeCompare(right.createdAt)
    || left.id.localeCompare(right.id)
}

/**
 * Whether a goal can follow another: one from a longer period that overlaps its own. Only a supporting
 * goal can also help a goal in the same period.
 */
export function canBeParent(parent: Pick<Goal, 'periodType' | 'periodStart'>, child: Pick<Goal, 'type' | 'periodType' | 'periodStart'>): boolean {
  const rank = { week: 0, month: 1, year: 2 } as const
  if (parent.periodType === child.periodType) return child.type === 'supporting' && parent.periodStart === child.periodStart
  if (rank[parent.periodType] < rank[child.periodType]) return false
  return parent.periodStart < periodEndExclusive(child.periodType, child.periodStart)
    && child.periodStart < periodEndExclusive(parent.periodType, parent.periodStart)
}
