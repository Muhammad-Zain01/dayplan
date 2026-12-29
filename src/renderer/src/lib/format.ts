import { localDateKey as dateKey } from '../../../shared/period'

export { dateKey }

export function todayKey(): string {
  return dateKey(new Date())
}

export function dateKeyOffset(days: number, from = new Date()): string {
  return dateKey(new Date(from.getFullYear(), from.getMonth(), from.getDate() + days))
}

export function parseDateKey(value: string): Date {
  return new Date(`${value}T12:00:00`)
}

export function formatDateKey(value: string, options: Intl.DateTimeFormatOptions): string {
  const date = parseDateKey(value)
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat(undefined, options).format(date)
}

export function formatRelativeDay(value: string, today = todayKey()): string {
  if (value === today) return 'Today'
  if (value === dateKeyOffset(1, parseDateKey(today))) return 'Tomorrow'
  if (value === dateKeyOffset(-1, parseDateKey(today))) return 'Yesterday'
  return formatDateKey(value, { weekday: 'short', month: 'short', day: 'numeric' })
}

export function formatDuration(seconds: number): string {
  if (seconds > 0 && seconds < 60) return seconds < 1 ? '<1s' : `${Math.floor(seconds)}s`
  const totalMinutes = Math.round(seconds / 60)
  const hours = Math.floor(totalMinutes / 60)
  const minutes = totalMinutes % 60
  if (hours === 0) return `${minutes}m`
  return minutes === 0 ? `${hours}h` : `${hours}h ${minutes}m`
}

export function formatClock(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds))
  return `${String(Math.floor(safe / 60)).padStart(2, '0')}:${String(safe % 60).padStart(2, '0')}`
}

export function formatHour(hour: number): string {
  return `${hour % 12 || 12} ${hour < 12 ? 'AM' : 'PM'}`
}

export function formatRefreshTime(value: string | undefined): string | null {
  if (!value) return null
  const date = new Date(value)
  return Number.isFinite(date.getTime()) ? new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(date) : null
}

export function percentChange(current: number, previous: number): number | null {
  if (previous === 0) return current === 0 ? 0 : null
  return Math.round((current - previous) / previous * 100)
}
