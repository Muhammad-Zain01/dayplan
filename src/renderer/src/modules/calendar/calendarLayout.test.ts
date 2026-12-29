import { describe, expect, it } from 'vitest'
import type { FocusCalendarBlock } from '../../../../shared/domain'
import { dayBarShare, DAY_HEIGHT, HOUR_HEIGHT, layoutDayBlocks, minutesIntoDay, shiftAnchor, visibleRange } from './calendarLayout'

const DAY = '2026-12-18'

function block(start: Date, end: Date, date = DAY): FocusCalendarBlock {
  return { intervalId: start.toISOString(), sessionId: 's', kind: 'focus', sessionStatus: 'completed', date, start: start.toISOString(), end: end.toISOString(), open: false }
}
const at = (hour: number, minute = 0, second = 0): Date => new Date(2026, 11, 18, hour, minute, second)

describe('calendar layout', () => {
  it('positions blocks by their local start and end minutes', () => {
    const [first, second] = layoutDayBlocks([block(at(10), at(11, 30)), block(at(9), at(9, 30))])
    expect(first).toMatchObject({ top: 9 * HOUR_HEIGHT, height: HOUR_HEIGHT / 2 })
    expect(second).toMatchObject({ top: 10 * HOUR_HEIGHT, height: 1.5 * HOUR_HEIGHT })
  })

  it('zooms the wall clock and preserves short interval hit targets', () => {
    const [item] = layoutDayBlocks([block(at(8),at(8,5))],HOUR_HEIGHT*3)
    expect(item).toMatchObject({top:8*HOUR_HEIGHT*3,height:18})
  })

  it('leaves a visible gap between two parts of a paused session', () => {
    const [first, second] = layoutDayBlocks([block(at(9), at(9, 10)), block(at(9, 20), at(9, 35))])
    expect(first!.top + first!.height).toBeLessThan(second!.top)
  })

  it('gives short blocks a visible height without covering the next one', () => {
    const [alone] = layoutDayBlocks([block(at(9), at(9, 1))])
    expect(alone!.height).toBe(18)
    const [short, next] = layoutDayBlocks([block(at(9), at(9, 1)), block(at(9, 5), at(9, 30))])
    expect(short!.height).toBeGreaterThanOrEqual(3)
    expect(short!.top + short!.height).toBeLessThanOrEqual(next!.top)
  })

  it('clips at the edges of the day', () => {
    expect(minutesIntoDay(DAY, new Date(2026, 11, 19).toISOString())).toBe(1440)
    expect(minutesIntoDay(DAY, new Date(2026, 11, 17, 23).toISOString())).toBe(0)
    const [late] = layoutDayBlocks([block(at(23, 59, 30), new Date(2026, 11, 19))])
    expect(late!.top + late!.height).toBeLessThanOrEqual(DAY_HEIGHT)
    expect(late!.height).toBeGreaterThan(0)
  })

  it('keeps unexpected overlaps apart', () => {
    const [first, second] = layoutDayBlocks([block(at(9), at(10)), block(at(9, 30), at(10, 30))])
    expect(second!.top).toBeGreaterThanOrEqual(first!.top + first!.height)
  })

  it('sizes month bars against the busiest day', () => {
    expect([0, 5 * 3600, 10 * 3600].map((seconds) => dayBarShare(seconds, 10 * 3600))).toEqual([0, 0.5, 1])
    expect(dayBarShare(3600, 3600)).toBe(0.25)
  })

  it('draws only the weeks a month touches and counts only that month', () => {
    expect(visibleRange('month', DAY)).toEqual({ from: '2026-11-30', to: '2027-01-04', summaryFrom: '2026-12-01', summaryTo: '2027-01-01', label: 'December 2026' })
    expect(visibleRange('month', '2027-02-10')).toMatchObject({ from: '2027-02-01', to: '2027-03-01' })
    expect(visibleRange('month', '2026-08-10')).toMatchObject({ from: '2026-07-27', to: '2026-09-07' })
    expect(visibleRange('week', DAY)).toMatchObject({ from: '2026-12-14', to: '2026-12-21', label: 'Dec 14 – 20, 2026' })
    expect(visibleRange('day', DAY)).toMatchObject({ from: DAY, to: '2026-12-19', label: 'Friday, December 18, 2026' })
  })

  it('moves back and forward by the visible period', () => {
    expect(shiftAnchor('day', '2026-12-31', 1)).toBe('2027-01-01')
    expect(shiftAnchor('week', DAY, -1)).toBe('2026-12-07')
    expect(shiftAnchor('month', '2026-12-31', 1)).toBe('2027-01-01')
    expect(shiftAnchor('month', '2027-03-31', -1)).toBe('2027-02-01')
  })
})
