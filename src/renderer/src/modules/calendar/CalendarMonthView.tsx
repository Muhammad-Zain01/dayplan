import type { FocusCalendarDay } from '../../../../shared/domain'
import { formatDateKey, formatDuration, todayKey } from '@/lib/format'
import { cn } from '@/lib/utils'
import { DeadlineChip, ReviewScoreChips } from './CalendarMarkerChips'
import { intensityStep } from './calendarLayout'
import type { CalendarMarkers } from './useCalendarMarkers'

const TINTS = [0, 10, 20, 32, 46] as const

function tint(step: 0 | 1 | 2 | 3 | 4): string | undefined {
  return step === 0 ? undefined : `color-mix(in srgb, var(--chart-focus) ${TINTS[step]}%, var(--card))`
}

export function CalendarMonthView({ days, markers, monthStart, monthEnd, onOpenDay }: { days: readonly FocusCalendarDay[]; markers: CalendarMarkers; monthStart: string; monthEnd: string; onOpenDay: (date: string) => void }) {
  const today = todayKey()
  return <div>
    <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-card">
      <div className="grid grid-cols-7 border-b border-border">
        {days.slice(0, 7).map((day) => <div key={day.date} className="py-2 text-center text-[11px] font-medium text-muted-foreground">{formatDateKey(day.date, { weekday: 'short' })}</div>)}
      </div>
      <div className="grid grid-cols-7 gap-px bg-border">
        {days.map((day) => {
          const inMonth = day.date >= monthStart && day.date < monthEnd
          const isFuture = day.date > today
          const step = isFuture ? 0 : intensityStep(day.focusSeconds)
          const total = isFuture ? null : formatDuration(day.focusSeconds)
          return <button
            key={day.date}
            type="button"
            data-calendar-cell={day.date}
            aria-current={day.date === today ? 'date' : undefined}
            aria-label={`${formatDateKey(day.date, { weekday: 'long', month: 'long', day: 'numeric' })}${total ? `, ${total} of focus` : ''}. Open day.`}
            onClick={() => onOpenDay(day.date)}
            className={cn(
              'relative flex h-[clamp(72px,calc((100vh-400px)/6),108px)] flex-col items-start bg-card p-2 text-left transition-[filter] hover:brightness-[0.97] focus-visible:z-10 dark:hover:brightness-125',
              day.date === today && 'z-[1] outline outline-2 -outline-offset-2 outline-primary',
            )}
            style={{ backgroundColor: tint(step) }}
          >
            <span className="flex w-full items-start justify-between gap-1"><span className={cn('text-xs font-medium tabular-nums', day.date === today ? 'text-primary' : inMonth ? 'text-foreground' : 'text-subtle-foreground')}>{Number(day.date.slice(8)) === 1 ? formatDateKey(day.date, { month: 'short', day: 'numeric' }) : Number(day.date.slice(8))}</span><span className="flex flex-wrap justify-end gap-0.5"><ReviewScoreChips reviews={markers.reviews.get(day.date)} /></span></span>
            <DeadlineChip goals={markers.deadlines.get(day.date)} className="mt-1" />
            {total && <span className={cn('mt-auto truncate text-[13px] font-semibold tabular-nums tracking-[-0.01em]', !day.focusSeconds ? 'font-normal text-subtle-foreground' : !inMonth && 'opacity-60')}>{day.focusSeconds ? total : '–'}</span>}
          </button>
        })}
      </div>
    </div>
    <div className="mt-3 flex items-center justify-end gap-1.5 text-[11px] text-muted-foreground" aria-hidden="true">
      <span className="mr-1">Focus per day</span>
      {([[1, '< 1h'], [2, '1–3h'], [3, '3–5h'], [4, '5h +']] as const).map(([step, label]) => <span key={step} className="flex items-center gap-1 pr-1.5"><span className="h-3 w-3 rounded-[3px] border border-border" style={{ backgroundColor: tint(step) }} />{label}</span>)}
    </div>
  </div>
}
