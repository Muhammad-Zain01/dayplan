import * as z from 'zod/v4'
import { ReadSourceSchema } from './calendarSchemas'
import { GOAL_MEASURES, GOAL_TYPES, MAX_CHECKLIST_ITEMS, MAX_STAGES, PERCENTAGE_TARGET, type ChecklistItem, type GoalStage } from './goalKinds'
import { checklistWeightProblem } from './checklist'
import { isDateKey, isPeriodAligned, PERIOD_TYPES } from './period'

export const MAX_GOAL_VALUE = 1_000_000

const hasAtMostTwoDecimals = (value: number): boolean => Math.abs(Math.round(value * 100) / 100 - value) < 1e-9

const positiveAmount = (name: string) => z.number({ error: `Enter a number for the ${name}.` })
  .gt(0, `The ${name} must be more than 0.`)
  .max(MAX_GOAL_VALUE, `The ${name} must be 1,000,000 or less.`)
  .refine(hasAtMostTwoDecimals, `Use at most two decimals for the ${name}.`)

const dateKey = (message: string) => z.string({ error: message }).refine(isDateKey, message)

export const PeriodTypeSchema = z.enum(PERIOD_TYPES, { error: 'Choose a week, month, or year.' })

export const PeriodSchema = z.object({
  periodType: PeriodTypeSchema,
  periodStart: dateKey('Choose a valid period.'),
}).strict().refine((period) => isPeriodAligned(period.periodType, period.periodStart), 'Choose the first day of the period.')

const StageSchema = z.object({
  name: z.string().trim().min(1, 'Name every stage.').max(24, 'Stage names must be 24 characters or less.'),
  date: dateKey('Choose a valid stage date.').nullable(),
}).strict()

const datesInOrder = (stages: readonly GoalStage[]): boolean => {
  const dates = stages.flatMap((stage) => stage.date ? [stage.date] : [])
  return dates.every((date, index) => index === 0 || dates[index - 1]! <= date)
}

export const StagesSchema = z.array(StageSchema, { error: 'Add at least two stages.' })
  .min(2, 'Add at least two stages: where you are now and where you want to be.')
  .max(MAX_STAGES, `Use ${MAX_STAGES} stages or fewer.`)
  .refine((stages) => new Set(stages.map((stage) => stage.name.toLowerCase())).size === stages.length, 'Each stage needs a different name.')
  .refine(datesInOrder, 'Put the stage dates in order.')

/** The first stage is where the person already is, so it has no date. */
const withoutStartDate = (stages: readonly GoalStage[]): GoalStage[] => stages.map(({ name, date }, index) => ({ name, date: index === 0 ? null : date }))

/** Stages as both databases store them. */
export function serializeStages(stages: readonly GoalStage[] | null): string | null {
  return stages && JSON.stringify(stages.map(({ name, date }) => ({ name, date })))
}

export function parseStages(text: string | null): GoalStage[] | null {
  if (text === null) return null
  try {
    const result = StagesSchema.safeParse(JSON.parse(text))
    return result.success ? result.data : null
  } catch {
    return null
  }
}

const ChecklistItemSchema = z.object({
  id: z.string().uuid('Choose a valid checklist item.').optional(),
  name: z.string().trim().min(1, 'Name every item.').max(60, 'Item names must be 60 characters or less.'),
  weight: z.number({ error: 'Enter a number for the weight.' }).gt(0, 'Each weight must be more than 0%.').max(100, 'Each weight must be 100% or less.')
    .refine(hasAtMostTwoDecimals, 'Use at most two decimals for a weight.').nullable().optional(),
}).strict()

export const ChecklistSchema = z.array(ChecklistItemSchema, { error: 'Add at least one item.' })
  .min(1, 'Add at least one item.')
  .max(MAX_CHECKLIST_ITEMS, `Use ${MAX_CHECKLIST_ITEMS} items or fewer.`)
  .refine((items) => new Set(items.map((item) => item.name.toLowerCase())).size === items.length, 'Each item needs a different name.')
  .refine((items) => new Set(items.map((item) => item.id ?? item)).size === items.length, 'Each item can only be listed once.')
  .superRefine((items, context) => {
    const problem = checklistWeightProblem(items)
    if (problem) context.addIssue({ code: 'custom', message: problem })
  })

/** A checklist as both databases store it. */
export function serializeChecklist(items: readonly ChecklistItem[] | null): string | null {
  return items && JSON.stringify(items.map(({ id, name, weight }) => ({ id, name, weight })))
}

export function parseChecklist(text: string | null): ChecklistItem[] | null {
  if (text === null) return null
  try {
    const result = ChecklistSchema.safeParse(JSON.parse(text))
    if (!result.success) return null
    const items = result.data.flatMap(({ id, name, weight }) => id ? [{ id, name, weight: weight ?? null }] : [])
    return items.length === result.data.length ? items : null
  } catch {
    return null
  }
}

/** Rules a goal can check on its own. Rules that need today's date or other goals live in GoalService. */
export const GoalDraftSchema = z.object({
  periodType: PeriodTypeSchema,
  periodStart: dateKey('Choose a valid period.'),
  title: z.string().trim().min(1, 'Add a goal title.').max(120, 'The goal title must be 120 characters or less.'),
  type: z.enum(GOAL_TYPES, { error: 'Choose a goal type.' }),
  measure: z.enum(GOAL_MEASURES, { error: 'Choose how to measure the goal.' }),
  stages: StagesSchema.nullable().optional(),
  checklist: ChecklistSchema.nullable().optional(),
  targetValue: positiveAmount('target').optional(),
  unit: z.string().trim().max(24, 'The unit must be 24 characters or less.').optional(),
  deadline: dateKey('Choose a valid deadline.'),
  parentGoalId: z.string().uuid('Choose a valid parent goal.').nullable().optional(),
}).strict().superRefine((draft, context) => {
  if (!isPeriodAligned(draft.periodType, draft.periodStart)) context.addIssue({ code: 'custom', path: ['periodStart'], message: 'Choose the first day of the period.' })
  if (draft.deadline < draft.periodStart) context.addIssue({ code: 'custom', path: ['deadline'], message: 'The deadline must be on or after the first day of the period.' })
  if (draft.measure === 'number' && draft.targetValue === undefined) context.addIssue({ code: 'custom', path: ['targetValue'], message: 'Enter a number for the target.' })
  if (draft.measure === 'number' && !draft.unit) context.addIssue({ code: 'custom', path: ['unit'], message: 'Add a unit, such as hours or pages.' })
  if (draft.measure === 'stages' && !draft.stages) context.addIssue({ code: 'custom', path: ['stages'], message: 'Add at least two stages: where you are now and where you want to be.' })
  if (draft.measure === 'checklist' && !draft.checklist) context.addIssue({ code: 'custom', path: ['checklist'], message: 'Add at least one item.' })
}).transform(({ stages, checklist, targetValue, unit, ...draft }) => {
  const plain = { ...draft, stages: null, checklist: null }
  if (draft.measure === 'percentage') return { ...plain, targetValue: PERCENTAGE_TARGET, unit: '%' }
  if (draft.measure === 'checklist') return { ...plain, checklist: checklist!.map(({ id, name, weight }) => ({ id, name, weight: weight ?? null })), targetValue: PERCENTAGE_TARGET, unit: '%' }
  if (draft.measure === 'stages') return { ...plain, stages: withoutStartDate(stages!), targetValue: stages!.length - 1, unit: 'stages' }
  return { ...plain, targetValue: targetValue!, unit: unit! }
})

export const ProgressEntryDraftSchema = z.object({
  amount: positiveAmount('amount'),
  note: z.string().trim().max(280, 'The note must be 280 characters or less.').nullable().optional(),
  recordedOn: dateKey('Choose a valid date.'),
}).strict()

const GoalIdSchema = z.string().uuid('Choose a valid goal.')

export const CurrentGoalsRequestSchema = z.object({ source: ReadSourceSchema.optional() }).strict()
export const PeriodGoalsRequestSchema = z.object({ periodType: PeriodTypeSchema, periodStart: dateKey('Choose a valid period.'), source: ReadSourceSchema.optional() }).strict()
export const GoalDeadlinesRequestSchema = z.object({ from: dateKey('Choose a valid start date.'), to: dateKey('Choose a valid end date.'), source: ReadSourceSchema.optional() }).strict()
export const GoalProgressRequestSchema = z.object({ goalId: GoalIdSchema, source: ReadSourceSchema.optional() }).strict()
export const UpdateGoalRequestSchema = z.object({ goalId: GoalIdSchema, draft: GoalDraftSchema }).strict()
export const DeleteGoalRequestSchema = z.object({ goalId: GoalIdSchema }).strict()
export const AddProgressRequestSchema = z.object({ goalId: GoalIdSchema, entry: ProgressEntryDraftSchema }).strict()
export const CheckItemRequestSchema = z.object({ goalId: GoalIdSchema, itemId: z.string().uuid('Choose a valid checklist item.'), done: z.boolean() }).strict()
export const RemoveProgressRequestSchema = z.object({ goalId: GoalIdSchema, entryId: z.string().uuid('Choose a valid progress entry.') }).strict()
