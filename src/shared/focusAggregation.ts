import type { SessionTiming, ActivityInfo, FocusCalendarBlock, FocusCalendarDay, FocusCalendarRange, FocusDashboardMetrics, FocusSessionKind, FocusSessionStatus, HourlyFocusTotal } from './domain'
import { localDateKey, localDaysBetween, nextLocalDay } from './period'

export interface FocusIntervalSpan {
  startedAt: string
  endedAt: string | null
}

export interface FocusIntervalRecord extends FocusIntervalSpan, ActivityInfo {
  id: string
  sessionId: string
  kind: FocusSessionKind
  sessionStatus: FocusSessionStatus
  session?: SessionTiming
  openStart?: string
}

export interface LocalDaySegment {
  date: string
  start: Date
  end: Date
  seconds: number
}

/** Cuts an interval at each local midnight inside the range. An open interval lasts until `now`. */
export function splitIntervalByLocalDay(interval: FocusIntervalSpan, rangeStart: Date, rangeEnd: Date, now: Date): LocalDaySegment[] {
  const segments: LocalDaySegment[] = []
  const intervalEnd = interval.endedAt ? new Date(interval.endedAt) : now
  const clippedEnd = Math.min(intervalEnd.getTime(), now.getTime(), rangeEnd.getTime())
  let cursor = new Date(Math.max(new Date(interval.startedAt).getTime(), rangeStart.getTime()))
  while (cursor.getTime() < clippedEnd) {
    const nextDay = nextLocalDay(cursor)
    const end = new Date(Math.min(nextDay.getTime(), clippedEnd))
    segments.push({ date: localDateKey(cursor), start: cursor, end, seconds: Math.floor((end.getTime() - cursor.getTime()) / 1000) })
    cursor = nextDay
  }
  return segments
}

export function addIntervalToLocalDays(interval: FocusIntervalSpan, rangeStart: Date, now: Date, totals: Map<string, number>): void {
  for (const segment of splitIntervalByLocalDay(interval, rangeStart, nextLocalDay(now), now)) {
    const total = totals.get(segment.date)
    if (total !== undefined) totals.set(segment.date, total + segment.seconds)
  }
}

export function addIntervalToLocalHours(interval: FocusIntervalSpan, dayStart: Date, now: Date, totals: HourlyFocusTotal[]): void {
  const intervalEnd = interval.endedAt ? new Date(interval.endedAt) : now
  const clippedEnd = Math.min(intervalEnd.getTime(), now.getTime(), nextLocalDay(dayStart).getTime())
  let cursor = new Date(Math.max(new Date(interval.startedAt).getTime(), dayStart.getTime()))
  while (cursor.getTime() < clippedEnd) {
    const nextHour = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate(), cursor.getHours() + 1)
    const segmentEnd = Math.min(nextHour.getTime(), clippedEnd)
    const target = totals[cursor.getHours()]
    if (target) target.seconds += Math.floor((segmentEnd - cursor.getTime()) / 1000)
    cursor = nextHour
  }
}

export interface FocusMetricsWindow {
  firstDay: Date
  todayStart: Date
  tomorrowStart: Date
}

export function focusMetricsWindow(days: number, now: Date): FocusMetricsWindow {
  return {
    firstDay: new Date(now.getFullYear(), now.getMonth(), now.getDate() - days + 1),
    todayStart: new Date(now.getFullYear(), now.getMonth(), now.getDate()),
    tomorrowStart: nextLocalDay(now),
  }
}

/** Builds dashboard metrics from focus intervals only; callers leave breaks out. */
export function summarizeFocusMetrics(focusIntervals: readonly FocusIntervalSpan[], todayCompletedSessions: number, days: number, now: Date): FocusDashboardMetrics {
  const { firstDay, todayStart, tomorrowStart } = focusMetricsWindow(days, now)
  const dayTotals = new Map(localDaysBetween(localDateKey(firstDay), localDateKey(tomorrowStart)).map((day) => [day, 0]))
  const hourlyFocusTime: HourlyFocusTotal[] = Array.from({ length: 24 }, (_, hour) => ({ hour, seconds: 0 }))
  for (const interval of focusIntervals) {
    addIntervalToLocalDays(interval, firstDay, now, dayTotals)
    addIntervalToLocalHours(interval, todayStart, now, hourlyFocusTime)
  }
  return {
    todaySeconds: dayTotals.get(localDateKey(now)) ?? 0,
    todayCompletedSessions,
    recentFocusTime: [...dayTotals].map(([date, seconds]) => ({ date, seconds })),
    hourlyFocusTime,
    refreshedAt: now.toISOString(),
  }
}

export function buildFocusCalendar(intervals: readonly FocusIntervalRecord[], from: Date, to: Date, now: Date): FocusCalendarRange {
  const days = new Map<string, FocusCalendarDay>()
  for (const date of localDaysBetween(localDateKey(from), localDateKey(to))) days.set(date, { date, focusSeconds: 0, breakSeconds: 0, sessionCount: 0 })
  const sessionsByDay = new Map<string, Set<string>>()
  const blocks: FocusCalendarBlock[] = []

  for (const interval of intervals) {
    for (const segment of splitIntervalByLocalDay(interval, from, to, now)) {
      const day = days.get(segment.date)
      if (!day) continue
      if (interval.kind === 'focus') {
        day.focusSeconds += segment.seconds
        const sessions = sessionsByDay.get(segment.date) ?? new Set<string>()
        sessions.add(interval.sessionId)
        sessionsByDay.set(segment.date, sessions)
        day.sessionCount = sessions.size
      } else {
        day.breakSeconds += segment.seconds
      }
      blocks.push({
        intervalId: interval.id,
        ...(interval.session && { session: { ...interval.session,
          seconds: interval.session.seconds + (interval.openStart ? Math.max(0, Math.floor((now.getTime() - Date.parse(interval.openStart)) / 1000)) : 0),
        } }),
        ...(interval.activity && { activity: interval.activity }),
        ...(interval.taskId && { taskId: interval.taskId }),
        sessionId: interval.sessionId,
        kind: interval.kind,
        sessionStatus: interval.sessionStatus,
        date: segment.date,
        start: segment.start.toISOString(),
        end: segment.end.toISOString(),
        open: interval.endedAt === null && segment.end.getTime() === now.getTime(),
      })
    }
  }

  const dayList = [...days.values()]
  const best = dayList.reduce<FocusCalendarDay | null>((top, day) => day.focusSeconds > (top?.focusSeconds ?? 0) ? day : top, null)
  return {
    from: from.toISOString(),
    to: to.toISOString(),
    blocks: blocks.sort((left, right) => left.start.localeCompare(right.start)),
    days: dayList,
    totals: {
      focusSeconds: dayList.reduce((sum, day) => sum + day.focusSeconds, 0),
      activeDays: dayList.filter((day) => day.focusSeconds > 0).length,
      bestDay: best?.date ?? null,
    },
    refreshedAt: now.toISOString(),
  }
}
