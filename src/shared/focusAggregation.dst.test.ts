import { describe, expect, it } from 'vitest'
import { buildFocusCalendar, splitIntervalByLocalDay, summarizeFocusMetrics, type FocusIntervalRecord } from './focusAggregation'
import { addLocalDays, localDaysBetween, nextLocalDay, periodEndExclusive, startOfLocalDay } from './period'

const interval = (startedAt: Date, endedAt: Date | null): FocusIntervalRecord => ({
  id: 'i', sessionId: 's', kind: 'focus', sessionStatus: endedAt ? 'completed' : 'running', startedAt: startedAt.toISOString(), endedAt: endedAt?.toISOString() ?? null,
})
const HOUR = 3600

describe('daylight saving days in New York', () => {
  it('runs in a zone with daylight saving', () => {
    expect(new Date(2026, 0, 1).getTimezoneOffset()).toBe(300)
    expect(new Date(2026, 6, 1).getTimezoneOffset()).toBe(240)
  })

  it('counts 23 hours on the spring-forward day and 25 on the fall-back day', () => {
    for (const [key, hours] of [['2026-03-08', 23], ['2026-11-01', 25], ['2026-03-09', 24]] as const) {
      const start = startOfLocalDay(key)
      const end = nextLocalDay(start)
      const range = buildFocusCalendar([interval(start, end)], start, end, new Date(2026, 11, 1))
      expect(range.days).toEqual([{ date: key, focusSeconds: hours * HOUR, breakSeconds: 0, sessionCount: 1 }])
    }
  })

  it('splits an overnight interval at the local midnight next to a clock change', () => {
    const start = new Date(2026, 2, 7, 23, 0)
    const end = new Date(2026, 2, 8, 4, 0)
    const segments = splitIntervalByLocalDay(interval(start, end), new Date(2026, 2, 1), new Date(2026, 3, 1), new Date(2026, 3, 1))
    expect(segments.map(({ date, seconds }) => [date, seconds])).toEqual([['2026-03-07', HOUR], ['2026-03-08', 3 * HOUR]])
  })

  it('keeps hourly totals equal to the day total when an hour repeats', () => {
    const start = new Date(2026, 10, 1, 0, 30)
    const metrics = summarizeFocusMetrics([interval(start, new Date(start.getTime() + 4 * HOUR * 1000))], 1, 7, new Date(2026, 10, 1, 12))
    expect(metrics.todaySeconds).toBe(4 * HOUR)
    expect(metrics.hourlyFocusTime.reduce((sum, hour) => sum + hour.seconds, 0)).toBe(4 * HOUR)
  })

  it('never skips or repeats a calendar day across clock changes', () => {
    expect(localDaysBetween('2026-03-01', '2026-04-01')).toHaveLength(31)
    expect(new Set(localDaysBetween('2026-10-25', '2026-11-08')).size).toBe(14)
    expect(addLocalDays('2026-11-01', 1)).toBe('2026-11-02')
    expect(periodEndExclusive('week', '2026-03-02')).toBe('2026-03-09')
    expect(periodEndExclusive('week', '2026-10-26')).toBe('2026-11-02')
  })
})
