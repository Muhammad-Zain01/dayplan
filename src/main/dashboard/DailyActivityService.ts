import type { DailyActivity, DailyActivitySpan } from '../../shared/domain'
import { addLocalDays, localDateKey, nextPeriodStart, periodStartFor, startOfLocalDay } from '../../shared/period'
import type { FocusCalendarService } from '../calendar/FocusCalendarService'
import type { TaskApplicationService } from '../tasks/TaskApplicationService'

/** Stays below Todoist's limit of three calendar months per request. */
const DAYS_PER_REQUEST = 85
const YEAR_DAYS = 365

/** Completed tasks and focus time per local day, for this month or the last twelve months. */
export class DailyActivityService {
  constructor(
    private readonly taskService: TaskApplicationService,
    private readonly calendarService: FocusCalendarService,
    private readonly clock: () => Date = () => new Date(),
  ) {}

  async getDailyActivity(workspaceId: string, span: DailyActivitySpan): Promise<DailyActivity> {
    const { from, to } = this.rangeFor(span)
    const [calendar, completed] = await Promise.all([
      this.calendarService.getActivityRange(workspaceId, { from: startOfLocalDay(from).toISOString(), to: startOfLocalDay(to).toISOString() }),
      // Focus history is local, so it stays visible when Todoist can't be reached.
      this.countCompletedTasks(workspaceId, from, to).catch(() => null),
    ])
    return {
      tasksAvailable: completed !== null,
      days: calendar.days.map(({ date, focusSeconds }) => ({ date, focusSeconds, completedTasks: completed?.get(date) ?? 0 })),
    }
  }

  private rangeFor(span: DailyActivitySpan): { from: string; to: string } {
    const now = this.clock()
    if (span === 'month') {
      const from = periodStartFor('month', now)
      return { from, to: nextPeriodStart('month', from) }
    }
    const today = localDateKey(now)
    return { from: periodStartFor('week', startOfLocalDay(addLocalDays(today, -YEAR_DAYS))), to: addLocalDays(today, 1) }
  }

  private async countCompletedTasks(workspaceId: string, from: string, to: string): Promise<Map<string, number>> {
    const end = [to, addLocalDays(localDateKey(this.clock()), 1)].sort()[0]!
    const requests: Array<{ since: string; until: string }> = []
    for (let since = from; since < end; since = addLocalDays(since, DAYS_PER_REQUEST)) {
      const until = addLocalDays(since, DAYS_PER_REQUEST)
      requests.push({ since, until: until < end ? until : end })
    }
    const pages = await Promise.all(requests.map(({ since, until }) =>
      this.taskService.listCompletedTasks(workspaceId, startOfLocalDay(since).toISOString(), startOfLocalDay(until).toISOString())))
    const counts = new Map<string, number>()
    for (const task of pages.flat()) {
      if (!task.completed_at) continue
      const date = localDateKey(new Date(task.completed_at))
      counts.set(date, (counts.get(date) ?? 0) + 1)
    }
    return counts
  }
}
