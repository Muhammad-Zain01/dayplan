import { useMemo, useState, type ReactNode } from 'react'
import { Download } from 'lucide-react'
import type { FocusCalendarBlock, ReadSource } from '../../../../shared/domain'
import { activityReport, activityWindow, groupActivities, periods } from '../../../../shared/activityReport'
import { ChartCard } from '@/components/charts/ChartCard'
import { StatFigure } from '@/components/charts/ChartParts'
import { ColumnChart } from '@/components/charts/ColumnChart'
import { niceMinuteMaximum } from '@/components/charts/scale'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Dialog, DialogContent, DialogHeader } from '@/components/ui/dialog'
import { Notice } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { formatDateKey, formatDuration, todayKey } from '@/lib/format'
import { useFocusCalendar } from '../calendar/useFocusCalendar'
import { ActivityBars, activityBarColor } from './ActivityHistory'
import { exportFocusCsv } from './exportFocusCsv'
import { FocusHeatmap } from './FocusHeatmap'

type ActivityReport = ReturnType<typeof activityReport>
type Dates = NonNullable<ReturnType<typeof activityWindow>>

const VISIBLE_ACTIVITIES = 6
const SESSION_LENGTHS = ['Under 15m', '15–29m', '30–59m', '1h or more']
const DAILY_COLUMNS = 31

const shortDate = (date: string): string => formatDateKey(date, { month: 'short', day: 'numeric' })

export function ActivityAnalytics({ source, days }: { source: ReadSource; days: number }) {
  const [period, setPeriod] = useState('Last ' + days + ' days')
  const [from, setFrom] = useState(todayKey)
  const [through, setThrough] = useState(todayKey)
  const dates = activityWindow(period, from, through)
  const picker = <div className="flex flex-wrap items-center justify-end gap-2">
    {period === 'Custom' && <>
      <Input className="h-8 w-36 text-xs" type="date" aria-label="First day" value={from} onChange={(event) => setFrom(event.target.value)} />
      <Input className="h-8 w-36 text-xs" type="date" aria-label="Last day" value={through} onChange={(event) => setThrough(event.target.value)} />
    </>}
    <select aria-label="Activity period" className="h-8 rounded-lg border border-border bg-card px-2 text-xs" value={period} onChange={(event) => setPeriod(event.target.value)}>
      {periods.map((name) => <option key={name}>{name}</option>)}
    </select>
  </div>
  if (!dates) return <Card className="mt-4 p-5">
    <div className="flex items-center justify-between gap-3"><h2 className="text-sm font-semibold">Focus by activity</h2>{picker}</div>
    <p className="mt-4 text-xs text-destructive">Choose a valid range of up to 366 days.</p>
  </Card>
  return <Report key={source + dates.from + dates.to} dates={dates} period={period === 'Custom' ? `${shortDate(dates.from)} – ${shortDate(dates.through)}` : period} picker={picker} source={source} />
}

function Report({ dates, period, picker, source }: { dates: Dates; period: string; picker: ReactNode; source: ReadSource }) {
  const { range, error, reload } = useFocusCalendar(dates.from, dates.to, source, true)
  const [showAll, setShowAll] = useState(false)
  const [selected, setSelected] = useState<string | null>(null)
  const report = useMemo(() => activityReport(range?.blocks ?? [], dates.from, dates.to), [range, dates.from, dates.to])
  const activityCount = useMemo(() => groupActivities(report.current).length, [report])
  const periodLabel = <span className="font-normal text-subtle-foreground">{period}</span>

  return <div className="mt-4 grid min-w-0 gap-4">
    <Card className="min-w-0 p-5">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="mr-auto text-sm font-semibold">Focus by activity</h2>
        {picker}
        <Button size="icon" variant="ghost" className="h-8 w-8" aria-label="Export CSV" title="Export CSV" disabled={!report.current.length} onClick={() => exportFocusCsv(report.current)}><Download size={14} /></Button>
      </div>
      {error ? <Notice tone="error" className="mt-4 items-center justify-between"><span>{error}</span><Button size="sm" variant="outline" onClick={reload}>Retry</Button></Notice>
        : !range ? <Skeleton className="mt-4 h-48 w-full rounded-xl" />
          : <>
            <div className="mt-4 grid max-w-md grid-cols-3 gap-4">
              <StatFigure label="Total focus" value={formatDuration(report.total)} />
              <StatFigure label="Sessions" value={report.count} />
              <StatFigure label="Best streak" value={`${report.best} ${report.best === 1 ? 'day' : 'days'}`} />
            </div>
            <div className="mt-5"><ActivityBars blocks={report.current} limit={showAll ? Infinity : VISIBLE_ACTIVITIES} onSelect={setSelected} /></div>
            {activityCount > VISIBLE_ACTIVITIES && <Button size="sm" variant="ghost" className="-ml-2 mt-1" onClick={() => setShowAll(!showAll)}>{showAll ? 'Show less' : `Show all ${activityCount}`}</Button>}
          </>}
    </Card>
    {report.total > 0 && <>
      <ChartCard title="Focus by weekday and hour" swatch="var(--chart-focus)" action={periodLabel}><FocusHeatmap hours={report.hours} /></ChartCard>
      <div className="grid gap-4 xl:grid-cols-2">
        <ChartCard title="Weekly focus" swatch="var(--chart-focus)" action={periodLabel}><TimeChart label="Focus time per week" values={report.weeks} titlePrefix="Week of " /></ChartCard>
        <ChartCard title="Session lengths" swatch="var(--chart-focus)" action={periodLabel}><SessionLengthChart report={report} /></ChartCard>
      </div>
    </>}
    {selected !== null && <ActivityDetails name={selected} blocks={report.current} dates={dates} period={period} onClose={() => setSelected(null)} />}
  </div>
}

function TimeChart({ label, values, titlePrefix = '', color = 'var(--chart-focus)' }: { label: string; values: ReadonlyMap<string, number>; titlePrefix?: string; color?: string }) {
  return <ColumnChart
    label={label}
    height={180}
    color={color}
    maximum={niceMinuteMaximum(Math.max(60, ...values.values()), 2)}
    labelEvery={Math.max(1, Math.ceil(values.size / 6))}
    formatValue={formatDuration}
    data={[...values].map(([date, value]) => ({ key: date, axisLabel: shortDate(date), title: titlePrefix + shortDate(date), value }))}
  />
}

function SessionLengthChart({ report }: { report: ActivityReport }) {
  return <ColumnChart
    label="Number of sessions by length"
    height={180}
    color="var(--chart-focus)"
    maximum={Math.ceil(Math.max(1, ...report.distribution) / 2) * 2}
    formatValue={(value) => `${value} ${value === 1 ? 'session' : 'sessions'}`}
    formatTick={String}
    data={report.distribution.map((value, index) => ({ key: String(index), axisLabel: SESSION_LENGTHS[index] ?? '', title: SESSION_LENGTHS[index] ?? '', value }))}
  />
}

function ActivityDetails({ name, blocks, dates, period, onClose }: { name: string; blocks: readonly FocusCalendarBlock[]; dates: Dates; period: string; onClose: () => void }) {
  const report = useMemo(() => activityReport(blocks.filter((block) => (block.activity ?? '') === name), dates.from, dates.to), [blocks, name, dates.from, dates.to])
  const byDay = report.daily.size <= DAILY_COLUMNS
  return <Dialog open onOpenChange={(open) => { if (!open) onClose() }}>
    <DialogContent>
      <DialogHeader title={name || 'Unlabeled'} description={period} />
      <div className="p-5">
        <div className="mb-5 grid grid-cols-3 gap-4">
          <StatFigure label="Time" value={formatDuration(report.total)} />
          <StatFigure label="Sessions" value={report.count} />
          <StatFigure label="Average session" value={formatDuration(report.count ? report.total / report.count : 0)} />
        </div>
        <TimeChart label={`Focus time on ${name || 'unlabeled sessions'} per ${byDay ? 'day' : 'week'}`} values={byDay ? report.daily : report.weeks} titlePrefix={byDay ? '' : 'Week of '} color={activityBarColor(name)} />
      </div>
    </DialogContent>
  </Dialog>
}
