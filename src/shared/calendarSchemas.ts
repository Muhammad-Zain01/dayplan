import * as z from 'zod/v4'

export const MAX_CALENDAR_DAYS = 43

export const ReadSourceSchema = z.enum(['local', 'supabase'])

export const CalendarRangeSchema = z.object({
  from: z.iso.datetime({ error: 'Choose a valid start date.' }),
  to: z.iso.datetime({ error: 'Choose a valid end date.' }),
}).strict()

export const CalendarRangeRequestSchema = CalendarRangeSchema.extend({ source: ReadSourceSchema.optional() }).strict()
