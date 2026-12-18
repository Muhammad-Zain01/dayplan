import type { FocusCalendarRange, ReadSource } from '../../shared/domain'
import { CalendarRangeSchema, MAX_CALENDAR_DAYS } from '../../shared/calendarSchemas'
import { buildFocusCalendar } from '../../shared/focusAggregation'
import { localDateKey, localDaysBetween, nextLocalDay, startOfLocalDay } from '../../shared/period'
import type { ReadSourceSelector } from '../sources/ReadSourceSelector'
import type { WorkspaceApplicationService } from '../workspaces/WorkspaceApplicationService'

const DAY_MS = 86_400_000

export class FocusCalendarService {
  constructor(
    private readonly sources: ReadSourceSelector,
    private readonly workspaceService: WorkspaceApplicationService,
    private readonly clock: () => Date = () => new Date(),
  ) {}

  async getCalendarRange(workspaceId: string, range: { from: string; to: string }, source: ReadSource = 'local'): Promise<FocusCalendarRange> {
    this.workspaceService.assertUsableWorkspace(workspaceId)
    const { from, to } = this.parseRange(range)
    const intervals = await this.sources.for(source).focus.listIntervals(workspaceId, from, to)
    return buildFocusCalendar(intervals, from, to, this.clock())
  }

  /** Widens the range to whole local days and keeps it within the supported span. */
  private parseRange(range: { from: string; to: string }): { from: Date; to: Date } {
    const result = CalendarRangeSchema.safeParse(range)
    if (!result.success) throw new Error(result.error.issues[0]?.message ?? 'Choose a valid date range.')
    const requestedFrom = new Date(result.data.from)
    const requestedTo = new Date(result.data.to)
    if (requestedFrom >= requestedTo) throw new Error('The start date must be before the end date.')
    const from = startOfLocalDay(localDateKey(requestedFrom))
    const lastDay = startOfLocalDay(localDateKey(requestedTo))
    const to = lastDay < requestedTo ? nextLocalDay(lastDay) : lastDay
    const isTooLong = to.getTime() - from.getTime() > (MAX_CALENDAR_DAYS + 1) * DAY_MS
      || localDaysBetween(localDateKey(from), localDateKey(to)).length > MAX_CALENDAR_DAYS
    if (isTooLong) throw new Error(`Choose a range of ${MAX_CALENDAR_DAYS} days or less.`)
    return { from, to }
  }
}
