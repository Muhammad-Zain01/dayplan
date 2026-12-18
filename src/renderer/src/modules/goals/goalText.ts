import type { GoalStatus, GoalWithProgress } from '../../../../shared/domain'
import type { PeriodType } from '../../../../shared/period'

const amount = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 })

export function formatAmount(value: number): string {
  return amount.format(value)
}

export function progressText(goal: GoalWithProgress): string {
  return `${formatAmount(goal.progress.value)} / ${formatAmount(goal.targetValue)} ${goal.unit}`
}

/** Reads a typed amount such as "1,250.5"; returns NaN when it is not a number. */
export function parseAmount(value: string): number {
  const normalized = value.replace(/[,\s]/g, '')
  return normalized === '' ? Number.NaN : Number(normalized)
}

export const STATUS_LABELS: Record<GoalStatus, string> = {
  active: 'Active',
  completed: 'Completed',
  missed: 'Missed',
  dropped: 'Dropped',
  carried: 'Carried over',
}

export const PACE_LABELS = { ahead: 'Ahead', on_track: 'On track', behind: 'Behind' } as const

export const CURRENT_PERIOD_TITLES: Record<PeriodType, string> = { week: 'This week', month: 'This month', year: 'This year' }
