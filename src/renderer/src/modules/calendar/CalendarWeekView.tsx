import type { FocusCalendarRange } from '../../../../shared/domain'
import { formatDateKey, formatDuration, todayKey } from '@/lib/format'
import { cn } from '@/lib/utils'
import { DeadlineChip, ReviewScoreChips } from './CalendarMarkerChips'
import { CalendarTimeGrid } from './CalendarTimeGrid'
import type { CalendarMarkers } from './useCalendarMarkers'

export function CalendarWeekView({ range, markers, onOpenDay }: { range: FocusCalendarRange; markers: CalendarMarkers; onOpenDay: (date: string) => void }) {
  const today = todayKey()
  const weekReview = markers.reviews.get(range.days.at(-1)?.date ?? '')?.filter((review) => review.periodType === 'week')
  return <CalendarTimeGrid
    days={range.days.map((day) => day.date)}
    blocks={range.blocks}
    corner={<ReviewScoreChips reviews={weekReview} />}
    header={range.days.map((day) => <button key={day.date} type="button" onClick={() => onOpenDay(day.date)} aria-label={`${formatDateKey(day.date, { weekday: 'long', month: 'long', day: 'numeric' })}, ${formatDuration(day.focusSeconds)} of focus. Open day.`} className="flex min-w-0 flex-col justify-start border-l border-border px-1 py-2 text-center transition-colors hover:bg-accent">
      <span className={cn('block text-[11px] font-medium', day.date === today ? 'text-primary' : 'text-muted-foreground')}>{formatDateKey(day.date, { weekday: 'short' })}</span>
      <span className={cn('mx-auto mt-0.5 flex h-7 w-7 items-center justify-center rounded-full text-[15px] font-semibold tabular-nums', day.date === today && 'bg-primary text-primary-foreground')}>{Number(day.date.slice(8))}</span>
      <span className={cn('mt-0.5 block w-full truncate text-[11px] font-medium tabular-nums', day.focusSeconds ? 'text-[var(--chart-focus)]' : 'text-subtle-foreground')}>{day.date > today ? ' ' : formatDuration(day.focusSeconds)}</span>
      <DeadlineChip goals={markers.deadlines.get(day.date)} className="mx-auto mt-1" />
    </button>)}
  />
}
