import * as z from 'zod/v4'
import { ReadSourceSchema } from './calendarSchemas'
import { PeriodTypeSchema } from './goalSchemas'
import { isDateKey, type PeriodType } from './period'

const PeriodStartSchema = z.string({ error: 'Choose a valid period.' }).refine(isDateKey, 'Choose a valid period.')

export const ReviewItemInputSchema = z.object({
  goalId: z.string().uuid('Choose a valid goal.'),
  outcome: z.enum(['done', 'not_done']),
  nextAction: z.enum(['carry', 'drop']).nullable(),
}).strict().superRefine((item, context) => {
  if (item.outcome === 'not_done' && item.nextAction === null) context.addIssue({ code: 'custom', path: ['nextAction'], message: 'Choose Carry or Drop for every goal that isn’t done.' })
  if (item.outcome === 'done' && item.nextAction !== null) context.addIssue({ code: 'custom', path: ['nextAction'], message: 'A finished goal can’t be carried or dropped.' })
})

export const ReviewPeriodSchema = z.object({ periodType: PeriodTypeSchema, periodStart: PeriodStartSchema }).strict()

export const CompleteReviewInputSchema = ReviewPeriodSchema.extend({
  items: z.array(ReviewItemInputSchema).min(1, 'This period has no goals to review.').max(500),
}).strict()

export interface ReviewHistoryFilter {
  /** Leave out to include every period type. */
  periodType?: PeriodType | undefined
  /** Only periods that overlap this range of local days; `to` is the first day after it. */
  from?: string | undefined
  to?: string | undefined
  limit: number
}

export const ReviewHistoryRequestSchema = z.object({
  periodType: PeriodTypeSchema.optional(),
  from: PeriodStartSchema.optional(),
  to: PeriodStartSchema.optional(),
  limit: z.number().int().min(1).max(200),
  source: ReadSourceSchema.optional(),
}).strict()
