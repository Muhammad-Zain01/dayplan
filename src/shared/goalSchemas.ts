import * as z from 'zod/v4'
import { ReadSourceSchema } from './calendarSchemas'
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

/** Rules a goal can check on its own. Rules that need today's date or other goals live in GoalService. */
export const GoalDraftSchema = z.object({
  periodType: PeriodTypeSchema,
  periodStart: dateKey('Choose a valid period.'),
  title: z.string().trim().min(1, 'Add a goal title.').max(120, 'The goal title must be 120 characters or less.'),
  targetValue: positiveAmount('target'),
  unit: z.string().trim().min(1, 'Add a unit, such as hours or pages.').max(24, 'The unit must be 24 characters or less.'),
  priority: z.number().int('Choose a priority from P1 to P4.').min(1, 'Choose a priority from P1 to P4.').max(4, 'Choose a priority from P1 to P4.'),
  deadline: dateKey('Choose a valid deadline.'),
  parentGoalId: z.string().uuid('Choose a valid parent goal.').nullable().optional(),
}).strict().superRefine((draft, context) => {
  if (!isPeriodAligned(draft.periodType, draft.periodStart)) context.addIssue({ code: 'custom', path: ['periodStart'], message: 'Choose the first day of the period.' })
  if (draft.deadline < draft.periodStart) context.addIssue({ code: 'custom', path: ['deadline'], message: 'The deadline must be on or after the first day of the period.' })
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
export const RemoveProgressRequestSchema = z.object({ goalId: GoalIdSchema, entryId: z.string().uuid('Choose a valid progress entry.') }).strict()
