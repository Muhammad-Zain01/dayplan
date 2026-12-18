import { useEffect, useMemo, useState } from 'react'
import { CalendarCheck, ChevronLeft, ChevronRight, Coffee, Gauge, Timer, Trophy } from 'lucide-react'
import type { FocusCalendarRange } from '../../../../shared/domain'
import { localDateKey, localDaysBetween } from '../../../../shared/period'
import { MetricTile } from '@/components/MetricTile'
import { PageHeader } from '@/components/PageHeader'
import { Button } from '@/components/ui/button'
import { Notice } from '@/components/ui/field'
import { Segmented } from '@/components/ui/segmented'
import { Skeleton } from '@/components/ui/skeleton'
import { formatDateKey, formatDuration, todayKey } from '@/lib/format'
import { DataSourceSwitch, ReadOnlySourceBanner, SourceErrorNotice } from '@/modules/sources/DataSourceSwitch'
import { useReadSource } from '@/modules/sources/ReadSourceContext'
import { CalendarDayView } from './CalendarDayView'
import { CalendarMonthView } from './CalendarMonthView'
import { CalendarWeekView } from './CalendarWeekView'
import { shiftAnchor, visibleRange, type CalendarView } from './calendarLayout'
import { useCalendarMarkers } from './useCalendarMarkers'
import { useFocusCalendar } from './useFocusCalendar'

const VIEW_OPTIONS = [
  { value: 'day' as const, label: 'Day', title: 'Day (D)' },
  { value: 'week' as const, label: 'Week', title: 'Week (W)' },
  { value: 'month' as const, label: 'Month', title: 'Month (M)' },
]

function shortcutIsBlocked(event: KeyboardEvent): boolean {
  const target = event.target as HTMLElement | null
  return event.metaKey || event.ctrlKey || event.altKey
    || Boolean(target?.closest('input, textarea, select, [contenteditable="true"], [role="dialog"]'))
    || document.querySelector('[role="dialog"]') !== null
}

export function CalendarPage() {
  const { source } = useReadSource()
  const [view, setView] = useState<CalendarView>('month')
  const [anchor, setAnchor] = useState(todayKey)
  const visible = useMemo(() => visibleRange(view, anchor), [view, anchor])
  const { range, loading, error, reload } = useFocusCalendar(visible.from, visible.to, source)
  const markers = useCalendarMarkers(visible.from, visible.to, source)

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (shortcutIsBlocked(event)) return
      const key = event.key.toLowerCase()
      if (key === 't') setAnchor(todayKey())
      else if (key === 'd') setView('day')
      else if (key === 'w') setView('week')
      else if (key === 'm') setView('month')
      else if (event.key === 'ArrowLeft') setAnchor((current) => shiftAnchor(view, current, -1))
      else if (event.key === 'ArrowRight') setAnchor((current) => shiftAnchor(view, current, 1))
      else return
      event.preventDefault()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [view])

  function openDay(date: string): void {
    setAnchor(date)
    setView('day')
  }

  const today = localDateKey(new Date())
  const summaryDays = (range?.days ?? []).filter((day) => day.date >= visible.summaryFrom && day.date < visible.summaryTo)
  const total = summaryDays.reduce((sum, day) => sum + day.focusSeconds, 0)
  const elapsedDays = localDaysBetween(visible.summaryFrom, visible.summaryTo).filter((day) => day <= today).length
  const best = summaryDays.reduce<{ date: string; focusSeconds: number } | null>((top, day) => day.focusSeconds > (top?.focusSeconds ?? 0) ? day : top, null)
  const activeDays = summaryDays.filter((day) => day.focusSeconds > 0).length
  const isEmpty = range !== null && range.blocks.length === 0

  return <div className="animate-rise">
    <PageHeader
      title="Calendar"
      meta={<span aria-live="polite">{visible.label}</span>}
      actions={<>
        <DataSourceSwitch />
        <div className="flex items-center gap-1">
          <Button variant="outline" size="icon" aria-label={`Previous ${view}`} title={`Previous ${view} (←)`} onClick={() => setAnchor(shiftAnchor(view, anchor, -1))}><ChevronLeft size={16} /></Button>
          <Button variant="outline" size="sm" title="Today (T)" onClick={() => setAnchor(todayKey())}>Today</Button>
          <Button variant="outline" size="icon" aria-label={`Next ${view}`} title={`Next ${view} (→)`} onClick={() => setAnchor(shiftAnchor(view, anchor, 1))}><ChevronRight size={16} /></Button>
        </div>
        <Segmented label="Calendar view" value={view} onChange={setView} options={VIEW_OPTIONS} />
      </>}
    />

    <ReadOnlySourceBanner />

    <div className="mb-4 grid grid-cols-4 gap-3 max-[700px]:grid-cols-2">
      <MetricTile label="Focus time" value={range ? total : undefined} format={formatDuration} icon={Timer} tone="focus" loading={loading} />
      {view === 'day' ? <DaySummaryTiles range={range} loading={loading} /> : <>
        <MetricTile label="Active days" value={range ? activeDays : undefined} icon={CalendarCheck} tone="primary" loading={loading} />
        <MetricTile label="Daily average" value={range ? Math.round(total / Math.max(1, elapsedDays)) : undefined} format={formatDuration} icon={Gauge} loading={loading} />
        <MetricTile label={best ? `Best day · ${formatDateKey(best.date, { month: 'short', day: 'numeric' })}` : 'Best day'} value={range ? best?.focusSeconds ?? 0 : undefined} format={formatDuration} icon={Trophy} tone="success" loading={loading} />
      </>}
    </div>

    {error && <SourceErrorNotice className="mb-4" message={error} onRetry={reload} />}
    {markers.error && !error && <Notice tone="error" className="mb-4">{markers.error}</Notice>}
    {isEmpty && !error && <Notice tone="info" className="mb-4">No focus time recorded in this period.</Notice>}
    {!range ? !error && <Skeleton className="h-[480px] w-full rounded-2xl" />
      : view === 'month' ? <CalendarMonthView days={range.days} markers={markers} monthStart={visible.summaryFrom} monthEnd={visible.summaryTo} onOpenDay={openDay} />
        : view === 'week' ? <CalendarWeekView range={range} markers={markers} onOpenDay={openDay} />
          : <CalendarDayView range={range} markers={markers} />}
  </div>
}

function DaySummaryTiles({ range, loading }: { range: FocusCalendarRange | null; loading: boolean }) {
  const day = range?.days[0]
  const longest = (range?.blocks ?? []).filter((block) => block.kind === 'focus')
    .reduce((top, block) => Math.max(top, (new Date(block.end).getTime() - new Date(block.start).getTime()) / 1000), 0)
  return <>
    <MetricTile label="Sessions" value={day?.sessionCount} icon={CalendarCheck} tone="primary" loading={loading} />
    <MetricTile label="Break time" value={day?.breakSeconds} format={formatDuration} icon={Coffee} loading={loading} />
    <MetricTile label="Longest block" value={range ? longest : undefined} format={formatDuration} icon={Trophy} tone="success" loading={loading} />
  </>
}
