import { useState } from 'react'
import { DayHistory,precise } from '@/modules/focus/ActivityHistory'
import { todayKey } from '@/lib/format'
import type { ReadSource, DashboardMetrics, FocusDashboardMetrics } from '../../../../shared/domain'
import { formatDateKey, formatDuration, formatHour } from '@/lib/format'
import type { SeriesSummary } from '@/lib/seriesSummary'
import { ColumnChart } from '../charts/ColumnChart'
import { DataTable } from '../charts/ChartParts'
import { RankedBars, StackedBreakdown } from '../charts/BreakdownCharts'
import { niceMinuteMaximum } from '../charts/scale'

const PRIORITIES = [
  { value: 4, label: 'Priority 1', color: 'var(--priority-1)' },
  { value: 3, label: 'Priority 2', color: 'var(--priority-2)' },
  { value: 2, label: 'Priority 3', color: 'var(--priority-3)' },
  { value: 1, label: 'Priority 4', color: 'var(--priority-4)' },
]

function axisLabel(date: string, days: number): string {
  return formatDateKey(date, days <= 7 ? { weekday: 'short' } : { month: 'short', day: 'numeric' })
}

function longDate(date: string): string {
  return formatDateKey(date, { weekday: 'short', month: 'short', day: 'numeric' })
}

export function DailyCompletionChart({ summary, days, height }: { summary: SeriesSummary; days: number; height?: number }) {
  return <>
    <ColumnChart
      data={summary.entries.map((entry) => ({ key: entry.date, axisLabel: axisLabel(entry.date, days), title: longDate(entry.date), value: entry.value }))}
      color="var(--chart-tasks)"
      label={`Tasks completed per day over the last ${days} days. ${summary.total} total, ${summary.average.toFixed(1)} per day on average.`}
      formatValue={(value) => Number.isInteger(value) ? String(value) : value.toFixed(1)}
      formatTick={(value) => String(Math.round(value))}
      average={summary.average}
      emptyMessage="No completed tasks in this range"
      {...(height ? { height } : {})}
    />
    <DataTable rows={summary.entries.map((entry) => ({ key: entry.date, label: longDate(entry.date), value: String(entry.value) }))} />
  </>
}

export function DailyFocusChart({ source='local',summary, days, height }: { source?:ReadSource; summary: SeriesSummary; days: number; height?: number }) {
  const [date,setDate]=useState('')
  const maximum = niceMinuteMaximum(Math.max(60, ...summary.entries.map((entry) => entry.value)), 2)
  return <>
    <ColumnChart
      data={summary.entries.map((entry) => ({ key: entry.date, axisLabel: axisLabel(entry.date, days), title: longDate(entry.date), value: entry.value }))}
      color="var(--chart-focus)"
      label={`Focus time per day over the last ${days} days. ${formatDuration(summary.total)} total.`}
      formatValue={precise}
      formatTick={formatDuration}
      onSelect={setDate}
      maximum={maximum}
      average={summary.average}
      emptyMessage="No focus sessions in this range"
      {...(height ? { height } : {})}
    />
    {date && <DayHistory date={date} source={source} close={()=>setDate('')}/>}
    <DataTable rows={summary.entries.map((entry) => ({ key: entry.date, label: longDate(entry.date), value: formatDuration(entry.value) }))} />
  </>
}

export function HourlyFocusChart({ source='local',metrics, height = 180 }: { source?:ReadSource; metrics: FocusDashboardMetrics | null; height?: number }) {
  const [hour,setHour]=useState<number|null>(null)
  const buckets = metrics?.hourlyFocusTime.length === 24 ? metrics.hourlyFocusTime : Array.from({ length: 24 }, (_, hour) => ({ hour, seconds: 0 }))
  const peak = buckets.reduce((highest, bucket) => bucket.seconds > highest.seconds ? bucket : highest, buckets[0] ?? { hour: 0, seconds: 0 })
  return <>
    <ColumnChart
      data={buckets.map((bucket) => ({ key: String(bucket.hour), axisLabel: formatHour(bucket.hour), title: `${formatHour(bucket.hour)}–${formatHour((bucket.hour + 1) % 24)}`, value: bucket.seconds }))}
      color="var(--chart-focus)"
      label="Focus time by hour today"
      formatValue={precise}
      formatTick={(value) => `${Math.round(value / 60)}m`}
      maximum={Math.max(60 * 60,peak.seconds)}
      {...(peak.seconds > 0 ? { highlightKey: String(peak.hour) } : {})}
      currentKey={String(new Date().getHours())}
      onSelect={key=>setHour(Number(key))}
      labelEvery={6}
      height={height}
      emptyMessage="No focus recorded today"
    />
    {hour!==null && <DayHistory date={todayKey()} source={source} hour={hour} close={()=>setHour(null)}/>}
    <DataTable summary="Show hours"  rows={buckets.filter((bucket) => bucket.seconds > 0).map((bucket) => ({ key: String(bucket.hour), label: formatHour(bucket.hour), value: formatDuration(bucket.seconds) }))} />
  </>
}

export function weekdayStats(metrics: DashboardMetrics | null) {
  return (metrics?.completionsByWeekday ?? []).map((item) => ({
    weekday: item.weekday,
    label: new Intl.DateTimeFormat(undefined, { weekday: 'short' }).format(new Date(2024, 0, 7 + item.weekday)),
    longLabel: new Intl.DateTimeFormat(undefined, { weekday: 'long' }).format(new Date(2024, 0, 7 + item.weekday)),
    average: item.days ? item.total / item.days : 0,
    total: item.total,
  }))
}

export function WeekdayChart({ metrics }: { metrics: DashboardMetrics | null }) {
  const stats = weekdayStats(metrics)
  const best = stats.reduce<(typeof stats)[number] | null>((top, item) => item.average > 0 && (!top || item.average > top.average) ? item : top, null)
  return <>
    <ColumnChart
      data={stats.map((item) => ({ key: String(item.weekday), axisLabel: item.label, title: `${item.longLabel} average`, value: item.average }))}
      color="var(--chart-tasks)"
      label="Average completed tasks by weekday over the last 90 days"
      formatValue={(value) => value.toFixed(1)}
      formatTick={(value) => Number.isInteger(value) ? String(value) : value.toFixed(1)}
      {...(best ? { highlightKey: String(best.weekday) } : {})}
      height={180}
      emptyMessage="No completion history yet"
    />
    <DataTable rows={stats.map((item) => ({ key: String(item.weekday), label: item.longLabel, value: `${item.average.toFixed(1)} / day` }))} />
  </>
}

export function PriorityBreakdown({ metrics }: { metrics: DashboardMetrics | null }) {
  return <StackedBreakdown
    label="Open tasks by priority"
    unit="open tasks"
    items={PRIORITIES.map((priority) => ({ key: String(priority.value), label: priority.label, color: priority.color, value: metrics?.activeTasksByPriority.find((item) => item.priority === priority.value)?.count ?? 0 }))}
  />
}

export function ProjectBreakdown({ metrics }: { metrics: DashboardMetrics | null }) {
  const projects = metrics?.activeTasksByProject ?? []
  if (!projects.length) return <p className="py-6 text-center text-xs text-muted-foreground">No open tasks</p>
  return <RankedBars label="Open tasks by project" color="var(--chart-tasks)" items={projects.map((project) => ({ key: project.projectId ?? 'inbox', label: project.name, value: project.count }))} />
}
