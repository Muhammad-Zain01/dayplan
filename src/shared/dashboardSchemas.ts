import * as z from 'zod/v4'

export const DailyActivityRequestSchema = z.object({ span: z.enum(['month', 'year'], { error: 'Choose month or year.' }) }).strict()
