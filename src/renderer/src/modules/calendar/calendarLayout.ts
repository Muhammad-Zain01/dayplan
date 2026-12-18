import type { FocusCalendarBlock } from '../../../../shared/domain'
import { addLocalDays, dateRangeLabel, localDateKey, nextPeriodStart, periodLabel, periodStartFor, shiftPeriod, startOfLocalDay } from '../../../../shared/period'

export type CalendarView = 'month' | 'week' | 'day'

export const MINUTES_PER_DAY = 1440
export const HOUR_HEIGHT = 56
export const DAY_HEIGHT = HOUR_HEIGHT * 24
const MIN_VISIBLE_HEIGHT = 18
const SMALLEST_HEIGHT = 3
const PAUSE_GAP = 3

/** Wall-clock minutes from the top of the day's 24-hour grid, limited to that day. */
export function minutesIntoDay(date: string, instant: string): number {
  const at = new Date(instant)
  const key = localDateKey(at)
  if (key < date) return 0
  if (key > date) return MINUTES_PER_DAY
  return at.getHours() * 60 + at.getMinutes() + at.getSeconds() / 60
}

export function minutesToPixels(minutes: number): number {
  return minutes / 60 * HOUR_HEIGHT
}

export interface PositionedBlock {
  block: FocusCalendarBlock
  top: number
  height: number
}

/**
 * Places one day's blocks. Short blocks grow to a clickable height, but always leave a gap
 * before the next block and stay inside the day.
 */
export function layoutDayBlocks(blocks: readonly FocusCalendarBlock[]): PositionedBlock[] {
  const sorted = [...blocks].sort((left, right) => left.start.localeCompare(right.start))
  let previousBottom = 0
  return sorted.map((block, index) => {
    const naturalTop = minutesToPixels(minutesIntoDay(block.date, block.start))
    const naturalBottom = minutesToPixels(minutesIntoDay(block.date, block.end))
    const top = Math.min(Math.max(naturalTop, previousBottom), DAY_HEIGHT - SMALLEST_HEIGHT)
    const next = sorted[index + 1]
    const limit = next ? Math.max(top, minutesToPixels(minutesIntoDay(next.date, next.start))) : DAY_HEIGHT
    const height = Math.max(SMALLEST_HEIGHT, naturalBottom - top, Math.min(MIN_VISIBLE_HEIGHT, limit - top - PAUSE_GAP))
    const clipped = Math.min(height, DAY_HEIGHT - top)
    previousBottom = top + clipped
    return { block, top, height: clipped }
  })
}

/** Four tint steps for a day's focus time; 0 means no focus. */
export function intensityStep(focusSeconds: number): 0 | 1 | 2 | 3 | 4 {
  const hours = focusSeconds / 3600
  if (hours <= 0) return 0
  if (hours < 1) return 1
  if (hours < 3) return 2
  return hours < 5 ? 3 : 4
}

export interface VisibleRange {
  /** First day drawn, as YYYY-MM-DD. */
  from: string
  /** First day after the drawn range. */
  to: string
  /** The part that counts towards the summary; smaller than the drawn range for a month. */
  summaryFrom: string
  summaryTo: string
  label: string
}

export function visibleRange(view: CalendarView, anchor: string): VisibleRange {
  if (view === 'day') {
    const to = addLocalDays(anchor, 1)
    const label = new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }).format(startOfLocalDay(anchor))
    return { from: anchor, to, summaryFrom: anchor, summaryTo: to, label }
  }
  const start = periodStartFor(view, startOfLocalDay(anchor))
  const end = nextPeriodStart(view, start)
  if (view === 'week') return { from: start, to: end, summaryFrom: start, summaryTo: end, label: dateRangeLabel(start, addLocalDays(end, -1)) }
  const gridStart = periodStartFor('week', startOfLocalDay(start))
  return { from: gridStart, to: addLocalDays(gridStart, 42), summaryFrom: start, summaryTo: end, label: periodLabel('month', start) }
}

export function shiftAnchor(view: CalendarView, anchor: string, direction: -1 | 1): string {
  return view === 'day' ? addLocalDays(anchor, direction) : shiftPeriod(view, periodStartFor(view, startOfLocalDay(anchor)), direction)
}
