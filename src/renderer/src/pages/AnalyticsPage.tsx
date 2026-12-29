import { ActivityAnalytics } from '@/modules/focus/ActivityAnalytics'
import { useCallback, useEffect, useState } from 'react'
import { CheckCircle2, CircleAlert, ListTodo, Timer } from 'lucide-react'
import type { DashboardMetrics, FocusDashboardMetrics } from '../../../shared/domain'
import {
  DailyCompletionChart,
  DailyFocusChart,
  HourlyFocusChart,
  PriorityBreakdown,
  ProjectBreakdown,
  WeekdayChart,
  weekdayStats,
} from '@/components/analytics/AnalyticsCharts'
import { ChartCard } from '@/components/charts/ChartCard'
import { Delta, StatFigure } from '@/components/charts/ChartParts'
import { MetricTile } from '@/components/MetricTile'
import { PageHeader } from '@/components/PageHeader'
import { Segmented } from '@/components/ui/segmented'
import { formatHour, formatDateKey, formatDuration, formatRefreshTime } from '@/lib/format'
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
    void window.dayplan
      .getFocusDashboardMetrics(90, 'supabase')
      .then((next) => {
        if (isCurrent()) {
          setMetrics(next)
          setError(null)
        }
      })
      .catch((caught: unknown) => {
        if (isCurrent()) setError(errorMessage(caught, 'The Supabase backup could not be loaded.'))
      })
  }, [])
  useEffect(() => {
    setMetrics(null)
    setError(null)
    if (!enabled) return
    let active = true
    const reload = (): void => load(() => active)
    reload()
    const unsubscribe = subscribeToSource('supabase', reload)
    return () => {
      active = false
      unsubscribe()
    }
  }, [enabled, load])
  return { metrics, error, reload: () => load() }
}

type Range = 7 | 30 | 90

const RANGE_OPTIONS = [
  { value: 7 as const, label: '7 days' },
  { value: 30 as const, label: '30 days' },
  { value: 90 as const, label: '90 days' },
]

export function AnalyticsPage({
  metrics,
  focusMetrics: localFocusMetrics,
  loading,
}: {
  metrics: DashboardMetrics | null
  focusMetrics: FocusDashboardMetrics | null
  loading: boolean
}) {
  const { source } = useReadSource()
  const backup = useBackupFocusMetrics(source === 'supabase')
  const focusMetrics = source === 'supabase' ? backup.metrics : localFocusMetrics
  const fromTodoist = source === 'supabase' ? 'From Todoist' : undefined
  const [range, setRange] = useState<Range>(30)
  const completion = summarizeSeries(
    (metrics?.recentCompletions ?? []).map((entry) => ({ date: entry.date, value: entry.count })),
    range,
  )
  const focus = summarizeSeries(
    (focusMetrics?.recentFocusTime ?? []).map((entry) => ({ date: entry.date, value: entry.seconds })),
    range,
  )
  const comparison = range < 90 ? `vs prior ${range} days` : undefined
  const bestWeekday = weekdayStats(metrics).reduce<{ longLabel: string; average: number } | null>(
    (top, item) => (item.average > 0 && (!top || item.average > top.average) ? item : top),
    null,
  )
  const peakHour = (focusMetrics?.hourlyFocusTime ?? []).reduce<{ hour: number; seconds: number } | null>(
    (top, bucket) => (bucket.seconds > 0 && (!top || bucket.seconds > top.seconds) ? bucket : top),
    null,
  )
  const updated = formatRefreshTime(metrics?.refreshedAt)

  return (
    <div className="animate-rise">
      <PageHeader
        title="Analytics"
        {...(updated ? { meta: `Updated ${updated}` } : {})}
        actions={
          <>
            <DataSourceSwitch />
            <Segmented label="Overview date range" value={range} onChange={setRange} options={RANGE_OPTIONS} />
          </>
        }
      />
      <ReadOnlySourceBanner />
      {backup.error && <SourceErrorNotice className="mb-4" message={backup.error} onRetry={backup.reload} />}

      <div className={metrics ? 'stagger grid grid-cols-2 gap-3 xl:grid-cols-4' : 'grid'}>
        {metrics && (
          <MetricTile
            label="Tasks completed"
            value={completion.total}
            icon={CheckCircle2}
            tone="primary"
            loading={loading}
            footer={
              fromTodoist ? (
                <span className="text-[11px] text-muted-foreground">{fromTodoist}</span>
              ) : (
                <Delta value={completion.change} {...(comparison ? { label: comparison } : {})} />
              )
            }
          />
        )}
        <MetricTile
          label="Focus time"
          value={focusMetrics ? focus.total : undefined}
          format={formatDuration}
          icon={Timer}
          tone="focus"
          loading={!focusMetrics}
          footer={<Delta value={focus.change} {...(comparison ? { label: comparison } : {})} />}
        />
        {metrics && (
          <>
            <MetricTile
              label="Open tasks"
              value={metrics?.openTasks}
              icon={ListTodo}
              loading={loading}
              footer={<span className="text-[11px] text-muted-foreground">{fromTodoist ?? 'Right now'}</span>}
            />
            <MetricTile
              label="Overdue"
              value={metrics?.overdue}
              icon={CircleAlert}
              tone={metrics?.overdue ? 'danger' : 'neutral'}
              loading={loading}
              footer={<span className="text-[11px] text-muted-foreground">{fromTodoist ?? 'Right now'}</span>}
            />
          </>
        )}
      </div>

      <ActivityAnalytics key={range} days={range} source={source} />
      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        {metrics && (
          <ChartCard
            title="Tasks completed per day"
            origin={fromTodoist}
            swatch="var(--chart-tasks)"
            stats={
              <>
                <StatFigure label="Daily average" value={completion.average.toFixed(1)} />
                <StatFigure
                  label="Best day"
                  value={completion.best ? completion.best.value : '—'}
                  detail={
                    completion.best && (
                      <span className="text-[11px] text-muted-foreground">
                        {formatDateKey(completion.best.date, { month: 'short', day: 'numeric' })}
                      </span>
                    )
                  }
                />
                <StatFigure
                  label="Active days"
                  value={
                    <>
                      {completion.activeDays}
                      <span className="text-sm font-medium text-muted-foreground">/{completion.entries.length}</span>
                    </>
                  }
                />
              </>
            }
          >
            <DailyCompletionChart summary={completion} days={range} />
          </ChartCard>
        )}

        <ChartCard
          title="Focus time per day"
          swatch="var(--chart-focus)"
          stats={
            <>
              <StatFigure label="Daily average" value={formatDuration(focus.average)} />
              <StatFigure
                label="Best day"
                value={focus.best ? formatDuration(focus.best.value) : '—'}
                detail={
                  focus.best && (
                    <span className="text-[11px] text-muted-foreground">{formatDateKey(focus.best.date, { month: 'short', day: 'numeric' })}</span>
                  )
                }
              />
              <StatFigure
                label="Active days"
                value={
                  <>
                    {focus.activeDays}
                    <span className="text-sm font-medium text-muted-foreground">/{focus.entries.length}</span>
                  </>
                }
              />
            </>
          }
          note="Breaks and paused time are not counted."
        >
          <DailyFocusChart source={source} summary={focus} days={range} />
        </ChartCard>

        {metrics && (
          <ChartCard
            title="Most productive weekday"
            origin={fromTodoist}
            swatch="var(--chart-tasks)"
            headline={
              bestWeekday ? (
                <>
                  {bestWeekday.longLabel}
                  <span className="ml-2 text-xs font-medium text-muted-foreground">{bestWeekday.average.toFixed(1)} tasks / day</span>
                </>
              ) : (
                '—'
              )
            }
            note="Average per weekday across the last 90 days."
          >
            <WeekdayChart metrics={metrics} />
          </ChartCard>
        )}

        <ChartCard
          title="Focus by hour · today"
          swatch="var(--chart-focus)"
          headline={
            peakHour ? (
              <>
                {formatHour(peakHour.hour)}
                <span className="ml-2 text-xs font-medium text-muted-foreground">peak · {formatDuration(peakHour.seconds)}</span>
              </>
            ) : (
              <span className="text-muted-foreground">No focus yet</span>
            )
          }
        >
          <HourlyFocusChart source={source} metrics={focusMetrics} />
        </ChartCard>

        {metrics && (
          <>
            <ChartCard
              title="Open tasks by priority"
              origin={fromTodoist}
              headline={
                metrics ? (
                  <>
                    {metrics.activeTasksByPriority.reduce((sum, item) => sum + item.count, 0)}
                    <span className="ml-2 text-xs font-medium text-muted-foreground">open</span>
                  </>
                ) : (
                  '—'
                )
              }
            >
              <PriorityBreakdown metrics={metrics} />
            </ChartCard>

            <ChartCard
              title="Open tasks by project"
              origin={fromTodoist}
              headline={
                metrics?.activeTasksByProject[0] ? (
                  <>
                    {metrics.activeTasksByProject[0].name}
                    <span className="ml-2 text-xs font-medium text-muted-foreground">largest</span>
                  </>
                ) : (
                  '—'
                )
              }
            >
              <ProjectBreakdown metrics={metrics} />
            </ChartCard>
          </>
        )}
      </div>
    </div>
  )
}
