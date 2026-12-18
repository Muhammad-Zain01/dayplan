import * as z from 'zod/v4'

export const SaveConnectionRequestSchema = z.object({
  connection_string: z.string({ error: 'Paste your Supabase connection string.' }).trim().min(1, 'Paste your Supabase connection string.').max(2_048, 'The connection string is too long.'),
}).strict()
