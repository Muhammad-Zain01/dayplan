import { describe, it, expect } from 'vitest'
import { activityWindow, activityReport, groupActivities } from './activityReport'
import { FocusStart, FocusTimerPreferencesSchema } from './activitySchemas'
import { buildFocusCalendar, type FocusIntervalRecord } from './focusAggregation'

describe('activity reports', () => {
  it('uses Monday, includes the last date, and limits the range to a year', () => {
    expect(activityWindow('This week', '', '', new Date(2026, 11, 19))).toEqual({
      from: '2026-12-14',
      through: '2026-12-19',
      to: '2026-12-20',
    })
    expect(activityWindow('Custom', '2024-01-01', '2024-12-31')?.to).toBe('2025-01-01')
    expect(activityWindow('Custom', '2024-01-01', '2025-01-01')).toBeNull()
    expect(activityWindow('Custom', '2024-02-30', '2024-03-01')).toBeNull()
  })
  it('counts resumed sessions once across midnight, excludes breaks and splits time by hour', () => {
    const at = (hour: number, minute = 0) => new Date(2026, 11, 14, hour, minute)
    const interval = (
      id: string,
      sessionId: string,
      start: Date,
      end: Date,
      activity = '',
      kind: 'break' | 'focus' = 'focus',
    ): FocusIntervalRecord => ({
      id,
      sessionId,
      kind,
      activity,
      sessionStatus: 'completed',
      startedAt: start.toISOString(),
      endedAt: end.toISOString(),
    })
    const { blocks } = buildFocusCalendar(
      [
        interval('a', '1', at(23, 50), at(24, 5), 'Work / Review'),
        interval('b', '1', at(24, 10), at(24, 15), 'Work / Review'),
        interval('c', '2', at(24, 15), at(24, 25), '', 'break'),
        interval('d', '3', at(30), at(30, 1)),
        interval('e', '4', at(-1), at(0), 'Work / Review'),
      ],
      at(-24),
      at(48),
      at(48),
    )
    const report = activityReport(blocks, '2026-12-14', '2026-12-16')
    expect(report).toMatchObject({ total: 1260, count: 2, best: 2, distribution: [1, 1, 0, 0] })
    expect(report.hours[0]?.[23]?.seconds).toBe(600)
    expect(report.hours[1]?.[0]?.seconds).toBe(600)
    expect([...report.daily.values()]).toEqual([600, 660])
  })
  it('puts unlabeled time last even when it is the longest', () => {
    const start = new Date(2026, 11, 14, 9)
    const session = (id: string, activity: string, minutes: number): FocusIntervalRecord => ({
      id, sessionId: id, kind: 'focus', activity, sessionStatus: 'completed', startedAt: start.toISOString(), endedAt: new Date(start.getTime() + minutes * 60_000).toISOString(),
    })
    const { blocks } = buildFocusCalendar([session('a', '', 90), session('b', 'Email', 10), session('c', 'Code', 45)], new Date(2026, 11, 14), new Date(2026, 11, 15), new Date(2026, 11, 15))
    expect(groupActivities(blocks).map((group) => group.name)).toEqual(['Code', 'Email', ''])
  })
  it('validates labels, task links and preference bounds while reading legacy preferences', () => {
    const legacy = { focusMinutes: 30, breakMinutes: 5 }
    expect(FocusTimerPreferencesSchema.parse(legacy)).toEqual(legacy)
    expect(FocusTimerPreferencesSchema.safeParse({ ...legacy, favorites: [0] }).success).toBe(false)
    expect(FocusStart.parse({ minutes: 5, activity: '  Plan  ' }).activity).toBe('Plan')
    for (const input of [{ activity: 'x'.repeat(201) }, { activity: 'two\nlines' }, { taskId: 'a/b' }, { minutes: 241 }]) {
      expect(FocusStart.safeParse({ minutes: 5, ...input }).success).toBe(false)
    }
  })
})
