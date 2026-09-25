import { LoaderCircle } from 'lucide-react'
import type { DashboardMetrics } from '../../../shared/domain'

type Range = 7 | 30 | 90
const view = { width: 760, height: 280, left: 54, right: 20, top: 22, bottom: 218 }

function niceMaximum(value: number): number {
  if (value <= 4) return 4
  const roughStep = value / 4
  const magnitude = 10 ** Math.floor(Math.log10(roughStep))
  const step = [1, 2, 2.5, 5, 10].find((candidate) => candidate * magnitude >= roughStep) ?? 10
  return step * magnitude * 4
}

function formatDate(dateKey: string, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat(undefined, options).format(new Date(`${dateKey}T12:00:00`))
}

export default function DashboardCompletionChart({ metrics, loading, days }: { metrics: DashboardMetrics | null; loading: boolean; days: Range }) {
  if (loading) return <div className="flex h-[290px] items-center justify-center text-sm text-muted-foreground"><LoaderCircle className="mr-2 animate-spin" size={16} />Updating completion history…</div>

  const entries = (metrics?.recentCompletions ?? []).slice(-days)
  const previousEntries = days < 90 ? (metrics?.recentCompletions ?? []).slice(-days * 2, -days) : []
  const total = entries.reduce((sum, entry) => sum + entry.count, 0)
  const previousTotal = previousEntries.reduce((sum, entry) => sum + entry.count, 0)
  const change = total - previousTotal
  const maximum = niceMaximum(Math.max(0, ...entries.map((entry) => entry.count)))
  const plotWidth = view.width - view.left - view.right
  const plotHeight = view.bottom - view.top
  const points = entries.map((entry, index) => ({
    ...entry,
    x: entries.length <= 1 ? view.left + plotWidth / 2 : view.left + index * plotWidth / (entries.length - 1),
    y: view.bottom - entry.count / maximum * plotHeight,
  }))
  const line = points.map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x} ${point.y}`).join(' ')
  const area = points.length ? `${line} L ${points.at(-1)?.x} ${view.bottom} L ${points[0]?.x} ${view.bottom} Z` : ''
  const interval = days === 7 ? 1 : days === 30 ? 5 : 15
  const xTicks = points.filter((point, index) => index === 0 || index === points.length - 1 || index % interval === 0)
  const ticks = Array.from({ length: 5 }, (_, index) => maximum * (1 - index / 4))

  return <div className="space-y-3">
    <div className="grid grid-cols-2 gap-2 rounded-xl bg-muted/35 px-3 py-2.5 text-xs sm:grid-cols-4">
      <div><div className="text-muted-foreground">Completed</div><div className="mt-1 text-base font-semibold tabular-nums">{total}</div></div>
      <div><div className="text-muted-foreground">Daily average</div><div className="mt-1 text-base font-semibold tabular-nums">{(total / Math.max(1, entries.length)).toFixed(1)}</div></div>
      <div><div className="text-muted-foreground">{days < 90 ? `vs previous ${days} days` : 'Prior period'}</div><div className={`mt-1 text-sm font-semibold tabular-nums ${change > 0 ? 'text-emerald-700 dark:text-emerald-300' : change < 0 ? 'text-rose-700 dark:text-rose-300' : 'text-foreground'}`}>{previousEntries.length ? `${change > 0 ? '+' : ''}${change} tasks` : 'Unavailable'}</div></div>
      <div><div className="text-muted-foreground">Best day</div><div className="mt-1 text-base font-semibold tabular-nums">{Math.max(0, ...entries.map((entry) => entry.count))}</div></div>
    </div>
    {!entries.length ? <div className="grid h-[230px] place-items-center text-sm text-muted-foreground">No completion history for this range.</div> : <div className="h-[250px] w-full" role="group" aria-label={`Task completions from Todoist: ${total} in the last ${days} days, average ${(total / Math.max(1, entries.length)).toFixed(1)} per day`}>
      <svg className="h-full w-full overflow-visible" viewBox={`0 0 ${view.width} ${view.height}`} preserveAspectRatio="none" aria-hidden="true">
        <defs><linearGradient id="completion-area-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="var(--primary)" stopOpacity="0.2" /><stop offset="100%" stopColor="var(--primary)" stopOpacity="0.015" /></linearGradient></defs>
        {ticks.map((tick) => {
          const y = view.bottom - tick / maximum * plotHeight
          return <g key={tick}><line x1={view.left} x2={view.width - view.right} y1={y} y2={y} stroke="var(--chart-grid)" /><text x={view.left - 12} y={y + 4} textAnchor="end" fill="var(--muted-foreground)" fontSize="11">{Math.round(tick)}</text></g>
        })}
        {area && <path d={area} fill="url(#completion-area-fill)" />}
        {line && <path d={line} fill="none" stroke="var(--primary)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />}
        {points.map((point) => <circle key={point.date} cx={point.x} cy={point.y} r={days === 7 ? 4 : 2.5} fill="var(--primary)" stroke="var(--card)" strokeWidth="1.5" vectorEffect="non-scaling-stroke"><title>{`${formatDate(point.date, { weekday: 'long', month: 'long', day: 'numeric' })}: ${point.count} completed`}</title></circle>)}
        {xTicks.map((point) => <text key={point.date} x={point.x} y={view.height - 18} textAnchor="middle" fill="var(--muted-foreground)" fontSize="10">{formatDate(point.date, days === 7 ? { weekday: 'short' } : { month: 'short', day: 'numeric' })}</text>)}
      </svg>
    </div>}
    {entries.length > 0 && <details className="group rounded-lg border border-border/60 px-3 py-2 text-xs">
      <summary className="cursor-pointer font-medium text-muted-foreground outline-none focus-visible:text-foreground">View daily values</summary>
      <ul className="mt-2 grid max-h-40 grid-cols-2 gap-x-6 gap-y-1 overflow-y-auto border-t border-border/60 pt-2 sm:grid-cols-3">{entries.map((entry) => <li key={entry.date} className="flex justify-between gap-3 text-muted-foreground"><span>{formatDate(entry.date, { weekday: 'short', month: 'short', day: 'numeric' })}</span><span className="font-medium tabular-nums text-foreground">{entry.count}</span></li>)}</ul>
    </details>}
  </div>
}
