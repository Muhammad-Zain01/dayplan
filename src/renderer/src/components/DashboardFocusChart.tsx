import { useEffect, useRef, useState } from 'react'
import { LoaderCircle } from 'lucide-react'
import type { FocusDashboardMetrics } from '../../../shared/domain'

interface FocusChartPoint {
  x: number
  y: number
  date: string
  seconds: number
  label: string
  fullDate: string
}

const chartHeight = 230
const chart = { left: 40, rightInset: 12, top: 16, bottom: 176 }

function formatMinutes(seconds: number): string {
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return `${minutes}m`
  const hours = Math.floor(minutes / 60)
  const remainder = minutes % 60
  return remainder ? `${hours}h ${remainder}m` : `${hours}h`
}

function formatAxisTime(seconds: number): string {
  const roundedSeconds = Math.round(seconds)
  if (roundedSeconds > 0 && roundedSeconds < 60) return `${roundedSeconds}s`
  return formatMinutes(roundedSeconds)
}

function getAxisMaximum(seconds: number): number {
  const minutes = Math.max(1, seconds / 60)
  const magnitude = 10 ** Math.floor(Math.log10(minutes))
  const normalized = minutes / magnitude
  const step = [1, 2, 5, 10].find((value) => normalized <= value) ?? 10
  return step * magnitude * 60
}

export default function DashboardFocusChart({ metrics, loading, days }: { metrics: FocusDashboardMetrics | null; loading: boolean; days: 7 | 30 | 90 }) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setWidth(Math.round(entry.contentRect.width))
    })
    observer.observe(container)
    return () => observer.disconnect()
  }, [])

  const chartWidth = Math.max(320, width)
  const chartRight = chartWidth - chart.rightInset
  const entries = (metrics?.recentFocusTime ?? []).slice(-days)
  const maxSeconds = getAxisMaximum(Math.max(60, ...entries.map(({ seconds }) => seconds)))
  const points: FocusChartPoint[] = entries.map((entry, index) => {
    const date = new Date(`${entry.date}T12:00:00`)
    return {
      x: entries.length > 1 ? chart.left + index * (chartRight - chart.left) / (entries.length - 1) : (chart.left + chartRight) / 2,
      y: chart.bottom - entry.seconds / maxSeconds * (chart.bottom - chart.top),
      date: entry.date,
      seconds: entry.seconds,
      label: days === 7
        ? new Intl.DateTimeFormat(undefined, { weekday: 'short' }).format(date)
        : index === 0 || index === entries.length - 1 || (index % 7 === 0 && index < entries.length - 7)
          ? new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(date)
          : '',
      fullDate: new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'short', day: 'numeric' }).format(date),
    }
  })
  const linePath = points.map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x} ${point.y}`).join(' ')
  const areaPath = points.length ? `${linePath} L ${points.at(-1)?.x} ${chart.bottom} L ${points[0]?.x} ${chart.bottom} Z` : ''
  const ticks = [maxSeconds, maxSeconds * 0.75, maxSeconds * 0.5, maxSeconds * 0.25, 0]
  const labelInterval = days === 7 ? 1 : days === 30 ? 5 : 15
  const dateLabels = points.filter((point, index) => index === 0 || index === points.length - 1 || index % labelInterval === 0)
  const totalSeconds = entries.reduce((sum, entry) => sum + entry.seconds, 0)
  const previousEntries = days < 90 ? (metrics?.recentFocusTime ?? []).slice(-days * 2, -days) : []
  const previousTotal = previousEntries.length === days ? previousEntries.reduce((sum, entry) => sum + entry.seconds, 0) : null
  const change = previousTotal === null ? 0 : totalSeconds - previousTotal

  return (
    <div ref={containerRef} className="w-full" role="group" aria-label={`Focus time chart: ${formatMinutes(totalSeconds)} in the last ${days} days`}>
      {loading
        ? <div className="flex h-[230px] items-center justify-center text-sm text-muted-foreground"><LoaderCircle className="mr-2 animate-spin" size={16} />Updating your focus history…</div>
        : <>
        <div className="mb-2 grid grid-cols-3 gap-2 rounded-xl bg-muted/35 px-3 py-2 text-[11px]">
          <div><div className="text-muted-foreground">Focused</div><div className="mt-1 text-sm font-semibold tabular-nums">{formatMinutes(totalSeconds)}</div></div>
          <div><div className="text-muted-foreground">Daily average</div><div className="mt-1 text-sm font-semibold tabular-nums">{formatMinutes(totalSeconds / Math.max(1, entries.length))}</div></div>
          <div><div className="text-muted-foreground">vs previous {days} days</div><div className={`mt-1 text-sm font-semibold tabular-nums ${previousTotal === null ? 'text-muted-foreground' : change > 0 ? 'text-emerald-700 dark:text-emerald-300' : change < 0 ? 'text-rose-700 dark:text-rose-300' : 'text-foreground'}`}>{previousTotal === null ? 'Unavailable' : `${change > 0 ? '+' : change < 0 ? '−' : ''}${formatMinutes(Math.abs(change))}`}</div></div>
        </div>
        <svg className="h-[210px] w-full" viewBox={`0 0 ${chartWidth} ${chartHeight}`} preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <linearGradient id="daily-focus-fill" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="var(--primary)" stopOpacity="0.2" />
            <stop offset="100%" stopColor="var(--primary)" stopOpacity="0.015" />
          </linearGradient>
        </defs>
        {ticks.map((tick) => {
          const y = chart.bottom - tick / maxSeconds * (chart.bottom - chart.top)
          return <g key={tick}>
          <line x1={chart.left} x2={chartRight} y1={y} y2={y} stroke="var(--chart-grid)" />
            <text x="31" y={y + 4} textAnchor="end" fill="var(--muted-foreground)" fontSize="11" fontWeight="500" fontFamily="Inter, ui-sans-serif, system-ui, sans-serif">{formatAxisTime(tick)}</text>
          </g>
        })}
        {areaPath && <path d={areaPath} fill="url(#daily-focus-fill)" />}
        {linePath && <path d={linePath} fill="none" stroke="var(--primary)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />}
        {points.map((point) => <g key={point.date}>
          <title>{`${point.fullDate}: ${formatMinutes(point.seconds)} focused`}</title>
          {days === 7 && <circle cx={point.x} cy={point.y} r="8" fill="var(--primary)" fillOpacity="0.1" />}
          <circle cx={point.x} cy={point.y} r={days === 7 ? 3.5 : 2.25} fill="var(--primary)" stroke="var(--card)" strokeWidth={days === 7 ? 2 : 1.5} />
        </g>)}
        {dateLabels.map((point) => <text key={`label-${point.date}`} x={point.x} y="207" textAnchor="middle" fill="var(--muted-foreground)" fontSize="10" fontWeight="500">{new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(new Date(`${point.date}T12:00:00`))}</text>)}
      </svg></>
      }
      {!loading && <details className="group rounded-lg border border-border/60 px-3 py-2 text-xs">
        <summary className="cursor-pointer font-medium text-muted-foreground outline-none focus-visible:text-foreground">View daily values</summary>
        <ul className="mt-2 grid max-h-40 grid-cols-2 gap-x-6 gap-y-1 overflow-y-auto border-t border-border/60 pt-2 sm:grid-cols-3">{entries.map((entry) => <li key={entry.date} className="flex justify-between gap-3 text-muted-foreground"><span>{new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' }).format(new Date(`${entry.date}T12:00:00`))}</span><span className="font-medium tabular-nums text-foreground">{formatMinutes(entry.seconds)}</span></li>)}</ul>
      </details>}
    </div>
  )
}
