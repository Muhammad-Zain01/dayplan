import type { McpServer } from '@modelcontextprotocol/server'
import { Activity, TaskLink } from '../../shared/activitySchemas'
import * as z from 'zod/v4'
import { MAX_CALENDAR_DAYS } from '../../shared/calendarSchemas'
import { addLocalDays, isDateKey, startOfLocalDay } from '../../shared/period'
import type { FocusCalendarService } from '../calendar/FocusCalendarService'
import { READ_ONLY_ANNOTATIONS, toolResult } from './toolResult'

const DateKeySchema = z.string().refine(isDateKey, 'Use a real date in YYYY-MM-DD form.')
const FocusCalendarSchema = z.object({
  from: z.iso.datetime(),
  to: z.iso.datetime(),
  blocks: z.array(z.object({
    intervalId: z.string(),
    session: z.object({ startedAt: z.iso.datetime(), endedAt: z.iso.datetime().nullable(), seconds: z.int().nonnegative(), target: z.int().positive() }).optional(),
    activity: Activity.optional(), taskId: TaskLink.optional(), sessionId: z.string(),
    kind: z.enum(['focus', 'break']),
    sessionStatus: z.enum(['running', 'paused', 'completed', 'ended_early']),
    date: z.iso.date(),
    start: z.iso.datetime(),
    end: z.iso.datetime(),
    open: z.boolean(),
  })),
  days: z.array(z.object({
    date: z.iso.date(),
    focusSeconds: z.number().int().nonnegative(),
    breakSeconds: z.number().int().nonnegative(),
    sessionCount: z.number().int().nonnegative(),
  })),
  totals: z.object({ focusSeconds: z.number().int().nonnegative(), activeDays: z.number().int().nonnegative(), bestDay: z.iso.date().nullable() }),
  refreshedAt: z.iso.datetime(),
})

export class FocusCalendarMcpTools {
  constructor(private readonly calendarService: FocusCalendarService) {}

  register(server: McpServer): void {
    server.registerTool('focus_calendar_list', {
      description: `List recorded focus and break blocks with focus totals per local day for the specified workspace. Both dates are included; the range can cover up to ${MAX_CALENDAR_DAYS} days. Breaks are excluded from focus totals.`,
      inputSchema: z.object({ workspace_id: z.string().uuid(), from_date: DateKeySchema, to_date: DateKeySchema }).strict(),
      outputSchema: FocusCalendarSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    }, async ({ workspace_id, from_date, to_date }) => {
      const range = { from: startOfLocalDay(from_date).toISOString(), to: startOfLocalDay(addLocalDays(to_date, 1)).toISOString() }
      return toolResult(await this.calendarService.getCalendarRange(workspace_id, range))
    })
  }
}
