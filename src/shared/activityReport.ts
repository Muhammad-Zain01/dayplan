import type { FocusCalendarBlock } from './domain'
import { addIntervalToLocalHours } from './focusAggregation'
import { addLocalDays, localDateKey, localDaysBetween, periodStartFor, startOfLocalDay, isDateKey } from './period'

export const periods = ['Today', 'Yesterday', 'Last 7 days', 'Last 30 days', 'Last 90 days', 'This week', 'This month', 'This year', 'Custom']

export function activityWindow(period: string, from: string, through: string, now = new Date()) {
  const today = localDateKey(now)
  if (period !== 'Custom') {
    through = period === 'Yesterday' ? addLocalDays(today, -1) : today
    const span = period === 'This week' ? 'week' : period === 'This month' ? 'month' : period === 'This year' ? 'year' : null
    from = span ? periodStartFor(span, now) : addLocalDays(through, 1 - (Number(period.split(' ')[1]) || 1))
  }
  if (!isDateKey(from) || !isDateKey(through) || from < '1900-01-01' || through > '9998-12-31' || through < from || through > addLocalDays(from, 365))
    return null
  return { from, through, to: addLocalDays(through, 1) }
}

export const dayParts = ['Morning', 'Afternoon', 'Evening', 'Night']
export function dayPart(hour: number) {
  return hour < 6 || hour >= 21 ? 3 : hour < 12 ? 0 : hour < 17 ? 1 : 2
}

export const secondsOf = (block: FocusCalendarBlock) => Math.floor((Date.parse(block.end) - Date.parse(block.start)) / 1000)
export const categoryOf = (label: string) => (label.includes(' / ') ? (label.split(' / ')[0] ?? '') : '')
export function activityColor(name = '') {
  if (!name) return 'var(--chart-focus)'
  let hash = 0
  for (const char of categoryOf(name) || name) hash = (hash * 31 + char.charCodeAt(0)) | 0
  return ['#7957d8', '#3680cc', '#c26825', '#ae5091', '#4e64cc', '#9e6d23'][Math.abs(hash) % 6] ?? 'var(--chart-focus)'
}
/** Longest first, with unlabeled time last. */
export function groupActivities(blocks: readonly FocusCalendarBlock[]) {
  const groups = new Map<string, { name: string; seconds: number; sessions: Set<string> }>()
  for (const block of blocks) {
    if (block.kind !== 'focus') continue
    const name = block.activity ?? ''
    const group = groups.get(name) ?? { name, seconds: 0, sessions: new Set<string>() }
    group.seconds += secondsOf(block)
    group.sessions.add(block.sessionId)
    groups.set(name, group)
  }
  return [...groups.values()].sort((a, b) => Number(!a.name) - Number(!b.name) || b.seconds - a.seconds)
}
export const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
export function activityReport(blocks: readonly FocusCalendarBlock[], from: string, to: string) {
  const daily = new Map(localDaysBetween(from, to).map((date) => [date, 0]))
  const weeks = new Map([...daily.keys()].map((date) => [periodStartFor('week', startOfLocalDay(date)), 0]))
  const hours = weekdays.map(() => Array.from({ length: 24 }, (_, hour) => ({ hour, seconds: 0 })))
  const sessions = new Map<string, number>()
  const current = blocks.filter((b) => b.kind === 'focus' && b.date >= from && b.date < to)
  for (const b of current) {
    const seconds = secondsOf(b)
    const day = startOfLocalDay(b.date)
    const week = periodStartFor('week', day)
    daily.set(b.date, (daily.get(b.date) ?? 0) + seconds)
    weeks.set(week, (weeks.get(week) ?? 0) + seconds)
    sessions.set(b.sessionId, (sessions.get(b.sessionId) ?? 0) + seconds)
    addIntervalToLocalHours({ startedAt: b.start, endedAt: b.end }, day, new Date(b.end), hours[(day.getDay() + 6) % 7] ?? [])
  }
  const lengths = [...sessions.values()]
  const distribution = [0, 15, 30, 60].map((min, i, limits) => lengths.filter((t) => t >= min * 60 && t < (limits[i + 1] ?? Infinity) * 60).length)
  let streak = 0
  let best = 0
  for (const value of daily.values()) {
    streak = value ? streak + 1 : 0
    best = Math.max(best, streak)
  }
  return { current, daily, weeks, hours, distribution, best, total: lengths.reduce((sum, seconds) => sum + seconds, 0), count: lengths.length }
}
