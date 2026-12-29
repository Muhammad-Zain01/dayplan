export const PERIOD_TYPES = ['week', 'month', 'year'] as const
export type PeriodType = typeof PERIOD_TYPES[number]

const DATE_KEY = /^(\d{4})-(\d{2})-(\d{2})$/
const LABEL_LOCALE = 'en-US'

/** The local calendar day of an instant as YYYY-MM-DD. */
export function localDateKey(date: Date): string {
  return `${String(date.getFullYear()).padStart(4, '0')}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

export function isDateKey(value: string): boolean {
  const match = DATE_KEY.exec(value)
  if (!match) return false
  return localDateKey(new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))) === value
}

/** Local midnight at the start of a YYYY-MM-DD day. */
export function startOfLocalDay(dateKey: string): Date {
  const match = DATE_KEY.exec(dateKey)
  if (!match || !isDateKey(dateKey)) throw new Error('Choose a valid date.')
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
}

export function nextLocalDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1)
}

/** Moves by calendar days, so 23- and 25-hour days count as one day. */
export function addLocalDays(dateKey: string, days: number): string {
  const date = startOfLocalDay(dateKey)
  return localDateKey(new Date(date.getFullYear(), date.getMonth(), date.getDate() + days))
}

/** Every local day from `from` up to, but not including, `to`. */
export function localDaysBetween(from: string, toExclusive: string): string[] {
  const days: string[] = []
  for (let day = from; day < toExclusive; day = addLocalDays(day, 1)) days.push(day)
  return days
}

export function periodStartFor(type: PeriodType, date: Date): string {
  const year = date.getFullYear()
  if (type === 'year') return localDateKey(new Date(year, 0, 1))
  if (type === 'month') return localDateKey(new Date(year, date.getMonth(), 1))
  const daysSinceMonday = (date.getDay() + 6) % 7
  return localDateKey(new Date(year, date.getMonth(), date.getDate() - daysSinceMonday))
}

export function shiftPeriod(type: PeriodType, start: string, count: number): string {
  const date = startOfLocalDay(start)
  if (type === 'year') return localDateKey(new Date(date.getFullYear() + count, 0, 1))
  if (type === 'month') return localDateKey(new Date(date.getFullYear(), date.getMonth() + count, 1))
  return addLocalDays(start, count * 7)
}

export function nextPeriodStart(type: PeriodType, start: string): string {
  return shiftPeriod(type, start, 1)
}

/** The first day after the period. */
export function periodEndExclusive(type: PeriodType, start: string): string {
  return nextPeriodStart(type, start)
}

export function periodLastDay(type: PeriodType, start: string): string {
  return addLocalDays(periodEndExclusive(type, start), -1)
}

export function isPeriodAligned(type: PeriodType, startDate: string): boolean {
  return isDateKey(startDate) && periodStartFor(type, startOfLocalDay(startDate)) === startDate
}

export function isDateInPeriod(type: PeriodType, start: string, dateKey: string): boolean {
  return dateKey >= start && dateKey < periodEndExclusive(type, start)
}

export function periodLabel(type: PeriodType, start: string): string {
  const first = startOfLocalDay(start)
  if (type === 'year') return String(first.getFullYear())
  if (type === 'month') return new Intl.DateTimeFormat(LABEL_LOCALE, { month: 'long', year: 'numeric' }).format(first)
  return dateRangeLabel(start, periodLastDay(type, start))
}

/** "Dec 14 – 20, 2026", with the month or year repeated only when it changes. */
export function dateRangeLabel(firstDay: string, lastDay: string): string {
  const first = startOfLocalDay(firstDay)
  const last = startOfLocalDay(lastDay)
  const monthDay = new Intl.DateTimeFormat(LABEL_LOCALE, { month: 'short', day: 'numeric' })
  if (first.getFullYear() !== last.getFullYear()) return `${monthDay.format(first)}, ${first.getFullYear()} – ${monthDay.format(last)}, ${last.getFullYear()}`
  const end = first.getMonth() === last.getMonth() ? String(last.getDate()) : monthDay.format(last)
  return `${monthDay.format(first)} – ${end}, ${last.getFullYear()}`
}
