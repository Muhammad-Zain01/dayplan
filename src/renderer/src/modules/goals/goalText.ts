import type { GoalProgressEntry, GoalStatus, GoalWithProgress } from '../../../../shared/domain'
import type { ChecklistItem, GoalMeasure, GoalStage, GoalType } from '../../../../shared/goalKinds'
import type { PeriodType } from '../../../../shared/period'
import { formatDateKey } from '../../lib/format'

const amount = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 })

export function formatAmount(value: number): string {
  return amount.format(value)
}

export function progressText(goal: GoalWithProgress): string {
  if (goal.measure === 'percentage') return `${formatAmount(goal.progress.value)}%`
  if (goal.checklist) return `${goal.progress.doneItemIds.length} of ${goal.checklist.length} done`
  if (goal.measure === 'stages' && goal.stages) {
    const target = goal.stages.at(-1)?.name
    return goal.progress.value >= goal.targetValue ? `Reached ${target}` : `${goal.stages[goal.progress.value]?.name} → ${target}`
  }
  return `${formatAmount(goal.progress.value)} / ${formatAmount(goal.targetValue)} ${goal.unit}`
}

/** One logged value: an added amount, a new percentage, a reached stage, or a ticked item. */
export function entryText(goal: GoalWithProgress, { amount: value, itemId }: GoalProgressEntry): string {
  if (goal.checklist) return goal.checklist.find((item) => item.id === itemId)?.name ?? 'Removed item'
  if (goal.measure === 'percentage') return `${formatAmount(value)}%`
  if (goal.measure === 'stages') return goal.stages?.[value]?.name ?? 'Unknown stage'
  return `+${formatAmount(value)} ${goal.unit}`
}

export function stageDate(date: string): string {
  return formatDateKey(date, { month: 'short', day: 'numeric', year: 'numeric' })
}

/** The next dated stage still ahead of the person, such as "B2 by Mar 1, 2027". */
export function nextStageText(goal: GoalWithProgress): string | null {
  const next = goal.stages?.find((stage, index) => index > goal.progress.value && stage.date)
  return next?.date ? `${next.name} by ${stageDate(next.date)}` : null
}

export function targetText(goal: { measure: GoalMeasure; targetValue: number; unit: string; stages: GoalStage[] | null; checklist: ChecklistItem[] | null }): string {
  if (goal.measure === 'percentage') return '100%'
  if (goal.checklist) return goal.checklist.map((item) => item.weight === null ? item.name : `${item.name} (${formatAmount(item.weight)}%)`).join(', ')
  if (goal.measure === 'stages' && goal.stages) return goal.stages.map((stage) => stage.date ? `${stage.name} (${stageDate(stage.date)})` : stage.name).join(' → ')
  return `${formatAmount(goal.targetValue)} ${goal.unit}`
}

export function updateLabel(measure: GoalMeasure): string {
  if (measure === 'checklist') return 'Check off'
  return measure === 'number' ? 'Add progress' : 'Update'
}

/** Reads a typed amount such as "1,250.5"; returns NaN when it is not a number. */
export function parseAmount(value: string): number {
  const normalized = value.replace(/[,\s]/g, '')
  return normalized === '' ? Number.NaN : Number(normalized)
}

export const TYPE_LABELS: Record<GoalType, string> = { primary: 'Primary', secondary: 'Secondary', supporting: 'Supporting' }

export const STATUS_LABELS: Record<GoalStatus, string> = {
  active: 'Active',
  completed: 'Completed',
  missed: 'Missed',
  dropped: 'Dropped',
  carried: 'Carried over',
}

export const PACE_LABELS = { ahead: 'Ahead', on_track: 'On track', behind: 'Behind' } as const

export const CURRENT_PERIOD_TITLES: Record<PeriodType, string> = { week: 'This week', month: 'This month', year: 'This year' }
