import type { FocusDashboardMetrics, ReadSource } from '../../shared/domain'
import { groupActivities } from '../../shared/activityReport'
import { buildFocusCalendar, focusMetricsWindow, summarizeFocusMetrics } from '../../shared/focusAggregation'
import type { ReadSourceSelector } from '../sources/ReadSourceSelector'

export class FocusDashboardService {
  constructor(
    private readonly sources: ReadSourceSelector,
    private readonly clock: () => Date = () => new Date(),
  ) {}

  async getMetrics(workspaceId: string, days: 7 | 30 | 90 = 30, source: ReadSource = 'local'): Promise<FocusDashboardMetrics> {
    const now = this.clock()
    const { firstDay, todayStart, tomorrowStart } = focusMetricsWindow(days, now)
    const reader = this.sources.for(source).focus
    const intervals = await reader.listIntervals(workspaceId, firstDay, tomorrowStart)
    const completedToday = await reader.countCompletedFocusSessions(workspaceId, todayStart, tomorrowStart)
    const focus = intervals.filter(interval => interval.kind === 'focus')
    const metrics = summarizeFocusMetrics(focus, completedToday, days, now)
    const activities = groupActivities(buildFocusCalendar(focus, firstDay, tomorrowStart, now).blocks)
      .map(group => ({ activity: group.name || null, seconds: group.seconds, sessions: group.sessions.size }))
    return { ...metrics, activities }
  }
}
