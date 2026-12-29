import { ActivityBars } from '../focus/ActivityHistory'
import type { FocusCalendarRange } from '../../../../shared/domain'
import { formatDuration, todayKey } from '@/lib/format'
import { BlockLegend } from './CalendarBlock'
import { DeadlineChip } from './CalendarMarkerChips'
import { CalendarTimeGrid } from './CalendarTimeGrid'
import type { CalendarMarkers } from './useCalendarMarkers'

export function CalendarDayView({ range, markers }: { range: FocusCalendarRange; markers: CalendarMarkers }) {
  const day = range.days[0]
  if (!day) return null
  const isFuture = day.date > todayKey()
  return (
    <>
      <CalendarTimeGrid
        days={[day.date]}
        blocks={range.blocks}
        header={
          <div className="flex flex-wrap items-center justify-between gap-2 border-l border-border px-4 py-2.5 text-xs">
            <span className="text-muted-foreground">
              {isFuture ? (
                'This day has not started yet'
              ) : (
                <>
                  <strong className="font-semibold text-[var(--chart-focus)]">{formatDuration(day.focusSeconds)}</strong> focus in {day.sessionCount}{' '}
                  {day.sessionCount === 1 ? 'session' : 'sessions'}
                  {day.breakSeconds > 0 && ` · ${formatDuration(day.breakSeconds)} break`}
                </>
              )}
            </span>
            <span className="flex min-w-0 items-center gap-3">
              <DeadlineChip goals={markers.deadlines.get(day.date)} />
              <BlockLegend />
            </span>
          </div>
        }
      />
      {!!range.blocks.length && (
        <div className="mt-4 rounded-2xl border border-border bg-card p-5 shadow-card">
          <h2 className="mb-4 text-sm font-medium">Activities</h2>
          <ActivityBars blocks={range.blocks} />
        </div>
      )}
    </>
  )
}
