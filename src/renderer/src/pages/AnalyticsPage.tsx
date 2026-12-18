import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { CheckCircle2, CircleAlert, ListTodo, Timer } from 'lucide-react'
import type { DashboardMetrics, FocusDashboardMetrics } from '../../../shared/domain'
import { DailyCompletionChart, DailyFocusChart, HourlyFocusChart, PriorityBreakdown, ProjectBreakdown, WeekdayChart, weekdayStats } from '@/components/analytics/AnalyticsCharts'
import { Delta, StatFigure } from '@/components/charts/ChartParts'
import { MetricTile } from '@/components/MetricTile'
import { PageHeader } from '@/components/PageHeader'
import { Card } from '@/components/ui/card'
import { Segmented } from '@/components/ui/segmented'
import { formatDateKey, formatDuration, formatRefreshTime } from '@/lib/format'
import { errorMessage } from '@/lib/errors'
import { summarizeSeries } from '@/lib/seriesSummary'
import { DataSourceSwitch, ReadOnlySourceBanner, SourceErrorNotice } from '@/modules/sources/DataSourceSwitch'
import { useReadSource } from '@/modules/sources/ReadSourceContext'
import { subscribeToSource } from '@/modules/sources/sourceChanges'

/** Focus totals from Supabase, loaded only while that view is open. */
function useBackupFocusMetrics(enabled: boolean): { metrics: FocusDashboardMetrics | null; error: string | null; reload: () => void } {
  const [metrics, setMetrics] = useState<FocusDashboardMetrics | null>(null)
  const [error, setError] = useState<string | null>(null)
  const load = useCallback((isCurrent: () => boolean = () => true): void => {
    void window.dayplan.getFocusDashboardMetrics(90, 'supabase')
      .then((next) => { if (isCurrent()) { setMetrics(next); setError(null) } })
      .catch((caught: unknown) => { if (isCurrent()) setError(errorMessage(caught, 'The Supabase backup could not be loaded.')) })
  }, [])
  useEffect(() => {
    setMetrics(null)
    setError(null)
    if (!enabled) return
    let active = true
    const reload = (): void => load(() => active)
    reload()
    const unsubscribe = subscribeToSource('supabase', reload)
    return () => { active = false; unsubscribe() }
  }, [enabled, load])
  return { metrics, error, reload: () => load() }
}

type Range = 7 | 30 | 90

const RANGE_OPTIONS = [{ value: 7 as const, label: '7 days' }, { value: 30 as const, label: '30 days' }, { value: 90 as const, label: '90 days' }]

export function AnalyticsPage({ metrics, focusMetrics: localFocusMetrics, loading }: { metrics: DashboardMetrics | null; focusMetrics: FocusDashboardMetrics | null; loading: boolean }) {
  const { source } = useReadSource()
  const backup = useBackupFocusMetrics(source === 'supabase')
  const focusMetrics = source === 'supabase' ? backup.metrics : localFocusMetrics
  const fromTodoist = source === 'supabase' ? 'From Todoist' : undefined
  const [range, setRange] = useState<Range>(30)
  const completion = summarizeSeries((metrics?.recentCompletions ?? []).map((entry) => ({ date: entry.date, value: entry.count })), range)
  const focus = summarizeSeries((focusMetrics?.recentFocusTime ?? []).map((entry) => ({ date: entry.date, value: entry.seconds })), range)
  const comparison = range < 90 ? `vs prior ${range} days` : undefined
  const bestWeekday = weekdayStats(metrics).reduce<{ longLabel: string; average: number } | null>((top, item) => item.average > 0 && (!top || item.average > top.average) ? item : top, null)
  const peakHour = (focusMetrics?.hourlyFocusTime ?? []).reduce<{ hour: number; seconds: number } | null>((top, bucket) => bucket.seconds > 0 && (!top || bucket.seconds > top.seconds) ? bucket : top, null)
  const updated = formatRefreshTime(metrics?.refreshedAt)

  return <div className="animate-rise">
    <PageHeader
      title="Analytics"
      {...(updated ? { meta: `Updated ${updated}` } : {})}
      actions={<><DataSourceSwitch /><Segmented label="Date range for all charts" value={range} onChange={setRange} options={RANGE_OPTIONS} /></>}
    />
    <ReadOnlySourceBanner />
    {backup.error && <SourceErrorNotice className="mb-4" message={backup.error} onRetry={backup.reload} />}

    <div className="stagger grid grid-cols-2 gap-3 xl:grid-cols-4">
      <MetricTile label="Tasks completed" value={metrics ? completion.total : undefined} icon={CheckCircle2} tone="primary" loading={loading} footer={fromTodoist ? <span className="text-[11px] text-muted-foreground">{fromTodoist}</span> : <Delta value={completion.change} {...(comparison ? { label: comparison } : {})} />} />
      <MetricTile label="Focus time" value={focusMetrics ? focus.total : undefined} format={formatDuration} icon={Timer} tone="focus" loading={!focusMetrics} footer={<Delta value={focus.change} {...(comparison ? { label: comparison } : {})} />} />
      <MetricTile label="Open tasks" value={metrics?.openTasks} icon={ListTodo} loading={loading} footer={<span className="text-[11px] text-muted-foreground">{fromTodoist ?? 'Right now'}</span>} />
      <MetricTile label="Overdue" value={metrics?.overdue} icon={CircleAlert} tone={metrics?.overdue ? 'danger' : 'neutral'} loading={loading} footer={<span className="text-[11px] text-muted-foreground">{fromTodoist ?? 'Right now'}</span>} />
    </div>

    <div className="mt-4 grid gap-4 xl:grid-cols-2">
      <ChartCard
        title="Tasks completed per day"
        origin={fromTodoist}
        swatch="var(--chart-tasks)"
        stats={<>
          <StatFigure label="Daily average" value={completion.average.toFixed(1)} />
          <StatFigure label="Best day" value={completion.best ? completion.best.value : '—'} detail={completion.best && <span className="text-[11px] text-muted-foreground">{formatDateKey(completion.best.date, { month: 'short', day: 'numeric' })}</span>} />
          <StatFigure label="Active days" value={<>{completion.activeDays}<span className="text-sm font-medium text-muted-foreground">/{completion.entries.length}</span></>} />
        </>}
      >
        <DailyCompletionChart summary={completion} days={range} />
      </ChartCard>

      <ChartCard
        title="Focus time per day"
        swatch="var(--chart-focus)"
        stats={<>
          <StatFigure label="Daily average" value={formatDuration(focus.average)} />
          <StatFigure label="Best day" value={focus.best ? formatDuration(focus.best.value) : '—'} detail={focus.best && <span className="text-[11px] text-muted-foreground">{formatDateKey(focus.best.date, { month: 'short', day: 'numeric' })}</span>} />
          <StatFigure label="Active days" value={<>{focus.activeDays}<span className="text-sm font-medium text-muted-foreground">/{focus.entries.length}</span></>} />
        </>}
        note="Breaks and paused time are not counted."
      >
        <DailyFocusChart summary={focus} days={range} />
      </ChartCard>

      <ChartCard title="Most productive weekday" origin={fromTodoist} swatch="var(--chart-tasks)" headline={bestWeekday ? <>{bestWeekday.longLabel}<span className="ml-2 text-xs font-medium text-muted-foreground">{bestWeekday.average.toFixed(1)} tasks / day</span></> : '—'} note="Average per weekday across the last 90 days.">
        <WeekdayChart metrics={metrics} />
      </ChartCard>

      <ChartCard title="Focus by hour · today" swatch="var(--chart-focus)" headline={peakHour ? <>{new Intl.DateTimeFormat(undefined, { hour: 'numeric' }).format(new Date(2024, 0, 1, peakHour.hour))}<span className="ml-2 text-xs font-medium text-muted-foreground">peak · {formatDuration(peakHour.seconds)}</span></> : <span className="text-muted-foreground">No focus yet</span>}>
        <HourlyFocusChart metrics={focusMetrics} />
      </ChartCard>

      <ChartCard title="Open tasks by priority" origin={fromTodoist} headline={metrics ? <>{metrics.activeTasksByPriority.reduce((sum, item) => sum + item.count, 0)}<span className="ml-2 text-xs font-medium text-muted-foreground">open</span></> : '—'}>
        <PriorityBreakdown metrics={metrics} />
      </ChartCard>

      <ChartCard title="Open tasks by project" origin={fromTodoist} headline={metrics?.activeTasksByProject[0] ? <>{metrics.activeTasksByProject[0].name}<span className="ml-2 text-xs font-medium text-muted-foreground">largest</span></> : '—'}>
        <ProjectBreakdown metrics={metrics} />
      </ChartCard>
    </div>
  </div>
}

function ChartCard({ title, origin, swatch, headline, stats, note, children }: { title: string; origin?: string | undefined; swatch?: string; headline?: ReactNode; stats?: ReactNode; note?: string; children: ReactNode }) {
  return <Card className="min-w-0 p-5">
    <div className="flex min-h-5 items-center gap-2 text-xs font-medium text-muted-foreground">
      {swatch && <span className="h-2.5 w-2.5 rounded-[3px]" style={{ backgroundColor: swatch }} />}
      <h2>{title}</h2>
      {origin && <span className="ml-auto rounded-md bg-secondary px-1.5 text-[10px] leading-5">{origin}</span>}
    </div>
    {headline && <div className="mt-1.5 truncate text-lg font-semibold tracking-[-0.02em]">{headline}</div>}
    {stats && <div className="mt-3 grid grid-cols-3 gap-4 border-b border-border pb-4">{stats}</div>}
    <div className="mt-4">{children}</div>
    {note && <p className="mt-2 text-[11px] text-subtle-foreground">{note}</p>}
  </Card>
}
