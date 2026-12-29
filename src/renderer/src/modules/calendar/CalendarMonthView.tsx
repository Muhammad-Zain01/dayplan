import type { FocusCalendarDay } from '../../../../shared/domain'
import { formatDateKey, formatDuration, todayKey } from '@/lib/format'
import { cn } from '@/lib/utils'
import { DeadlineChip, ReviewScoreChips } from './CalendarMarkerChips'
import { dayBarShare } from './calendarLayout'
import type { CalendarMarkers } from './useCalendarMarkers'

export function CalendarMonthView({ days, markers, monthStart, monthEnd, onOpenDay }: { days: readonly FocusCalendarDay[]; markers: CalendarMarkers; monthStart: string; monthEnd: string; onOpenDay: (date: string) => void }) {
  const today = todayKey()
  const isInMonth = (day: FocusCalendarDay): boolean => day.date >= monthStart && day.date < monthEnd
  const busiest = Math.max(0, ...days.filter(isInMonth).map((day) => day.focusSeconds))
  return <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-card">
    <div className="grid grid-cols-7 border-b border-border">
      {days.slice(0, 7).map((day) => <div key={day.date} className="py-2 text-center text-[11px] font-medium text-muted-foreground">{formatDateKey(day.date, { weekday: 'short' })}</div>)}
    </div>
    <div className="grid grid-cols-7 gap-px bg-border">
      {days.map((day) => <DayCell key={day.date} day={day} inMonth={isInMonth(day)} today={today} busiest={busiest} markers={markers} onOpen={() => onOpenDay(day.date)} />)}
    </div>
  </div>
}

function DayCell({ day, inMonth, today, busiest, markers, onOpen }: { day: FocusCalendarDay; inMonth: boolean; today: string; busiest: number; markers: CalendarMarkers; onOpen: () => void }) {
  const isToday = day.date === today
  const total = day.date > today ? null : formatDuration(day.focusSeconds)
  return <button
    type="button"
    data-calendar-cell={day.date}
    aria-current={isToday ? 'date' : undefined}
    aria-label={`${formatDateKey(day.date, { weekday: 'long', month: 'long', day: 'numeric' })}${total ? `, ${total} of focus` : ''}. Open day.`}
    onClick={onOpen}
    className="relative flex h-[clamp(84px,calc((100vh-400px)/5),124px)] flex-col bg-card p-2.5 text-left transition-colors hover:bg-accent focus-visible:z-10"
  >
    <span className="flex w-full items-start justify-between gap-1">
      <span className={cn('grid h-5 min-w-5 place-items-center rounded-full text-[11px] tabular-nums', isToday ? 'bg-primary px-1 font-semibold text-primary-foreground' : inMonth ? 'text-muted-foreground' : 'text-subtle-foreground opacity-60')}>{Number(day.date.slice(8))}</span>
      <span className="flex flex-wrap justify-end gap-0.5"><ReviewScoreChips reviews={markers.reviews.get(day.date)} /></span>
    </span>
    <DeadlineChip goals={markers.deadlines.get(day.date)} className="mt-1" />
    {total && day.focusSeconds > 0 && <span className="mt-auto grid w-full gap-1.5">
      <span className={cn('truncate text-[15px] font-semibold leading-none tabular-nums tracking-[-0.02em]', !inMonth && 'font-medium text-subtle-foreground opacity-60')}>{total}</span>
      <span className="h-1 overflow-hidden rounded-full bg-[var(--chart-track)]" aria-hidden="true">
        {inMonth && <span className="block h-full rounded-full bg-[var(--chart-focus)]" style={{ width: `${dayBarShare(day.focusSeconds, busiest) * 100}%` }} />}
      </span>
    </span>}
  </button>
}
