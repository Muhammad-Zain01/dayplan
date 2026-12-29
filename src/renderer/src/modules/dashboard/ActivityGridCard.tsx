import { useEffect, useRef, useState } from 'react'
import type { DailyActivity, DailyActivityDay, DailyActivitySpan } from '../../../../shared/domain'
import { ChartTooltip } from '@/components/charts/ColumnChart'
import { HeatLegend, heatColor } from '@/components/charts/heat'
import { useElementWidth } from '@/components/charts/useElementWidth'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Notice } from '@/components/ui/field'
import { Segmented } from '@/components/ui/segmented'
import { Skeleton } from '@/components/ui/skeleton'
import { errorMessage } from '@/lib/errors'
import { formatDateKey, formatDuration, todayKey } from '@/lib/format'
import { cn } from '@/lib/utils'

type Measure = 'tasks' | 'hours'

const COLORS: Record<Measure, string> = { tasks: 'var(--chart-tasks)', hours: 'var(--chart-focus)' }
const tasksText = (count: number): string => `${count.toLocaleString()} ${count === 1 ? 'task' : 'tasks'}`

function useDailyActivity(span: DailyActivitySpan): { activity: DailyActivity | null; error: string | null; reload: () => void } {
  const [activity, setActivity] = useState<DailyActivity | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const reload = (): void => setAttempt((current) => current + 1)

  useEffect(() => setActivity(null), [span])
  useEffect(() => {
    let active = true
    setError(null)
    void window.dayplan.getDailyActivity(span)
      .then((next) => { if (active) setActivity(next) })
      .catch((caught: unknown) => { if (active) setError(errorMessage(caught, 'Your activity could not be loaded.')) })
    return () => { active = false }
  }, [span, attempt])
  useEffect(() => {
    let lastStatus: string | null = null
    return window.dayplan.onFocusTimerState(({ status }) => {
      const finished = lastStatus !== null && status !== lastStatus && (status === 'completed' || status === 'ended_early')
      lastStatus = status
      if (finished) reload()
    })
  }, [])
  return { activity, error, reload }
}

export function ActivityGridCard() {
  const [measure, setMeasure] = useState<Measure>('tasks')
  const [span, setSpan] = useState<DailyActivitySpan>('year')
  const { activity, error, reload } = useDailyActivity(span)
  const days = activity?.days ?? []
  const tasksMissing = activity !== null && !activity.tasksAvailable
  const summary = `${tasksMissing ? '' : `${tasksText(days.reduce((sum, day) => sum + day.completedTasks, 0))} · `}${formatDuration(days.reduce((sum, day) => sum + day.focusSeconds, 0))} ${span === 'month' ? 'this month' : 'in the last year'}`

  return <Card className="min-w-0 p-5" data-activity-grid={span}>
    <div className="mb-4 flex flex-wrap items-center gap-2">
      <div className="mr-auto min-w-0">
        <h2 className="text-sm font-semibold">Activity</h2>
        <p className="mt-0.5 h-4 text-xs tabular-nums text-muted-foreground">{activity && summary}</p>
      </div>
      <Segmented size="sm" label="Show" value={measure} onChange={setMeasure} options={[{ value: 'tasks', label: 'Tasks' }, { value: 'hours', label: 'Hours' }]} />
      <Segmented size="sm" label="Period" value={span} onChange={setSpan} options={[{ value: 'month', label: 'Month' }, { value: 'year', label: 'Year' }]} />
    </div>
    {error ? <Notice tone="error" className="items-center justify-between"><span>{error}</span><Button size="sm" variant="outline" onClick={reload}>Retry</Button></Notice>
      : !activity ? <Skeleton className="h-32 w-full rounded-xl" />
        : tasksMissing && measure === 'tasks' ? <Notice tone="warning" className="items-center justify-between"><span>Completed tasks could not be loaded from Todoist.</span><Button size="sm" variant="outline" onClick={reload}>Retry</Button></Notice>
          : <ActivityGrid days={days} measure={measure} span={span} tasksMissing={tasksMissing} />}
  </Card>
}

function ActivityGrid({ days, measure, span, tasksMissing }: { days: readonly DailyActivityDay[]; measure: Measure; span: DailyActivitySpan; tasksMissing: boolean }) {
  const [container, width] = useElementWidth<HTMLDivElement>()
  const [hovered, setHovered] = useState<{ day: DailyActivityDay; x: number; y: number } | null>(null)
  const showDay = (day: DailyActivityDay, square: HTMLElement): void => {
    const area = container.current?.getBoundingClientRect()
    if (!area) return
    const { left, top, width: size } = square.getBoundingClientRect()
    setHovered({ day, x: left + size / 2 - area.left, y: top - area.top })
  }
  const Grid = span === 'year' ? YearGrid : MonthGrid
  return <div ref={container} className="relative" onPointerLeave={() => setHovered(null)}>
    <Grid days={days} measure={measure} onHover={showDay} />
    <div className="mt-3 flex justify-end"><HeatLegend color={COLORS[measure]} /></div>
    {hovered && <ChartTooltip
      x={hovered.x}
      y={hovered.y}
      containerWidth={width}
      title={formatDateKey(hovered.day.date, { weekday: 'short', month: 'short', day: 'numeric' })}
      value={`${tasksMissing ? '' : `${tasksText(hovered.day.completedTasks)} · `}${formatDuration(hovered.day.focusSeconds)}`}
      color={COLORS[measure]}
    />}
  </div>
}

interface GridProps {
  days: readonly DailyActivityDay[]
  measure: Measure
  onHover: (day: DailyActivityDay, square: HTMLElement) => void
}

const valueOf = (day: DailyActivityDay, measure: Measure): number => measure === 'tasks' ? day.completedTasks : day.focusSeconds

function DaySquare({ day, measure, busiest, onHover, className }: Omit<GridProps, 'days'> & { day: DailyActivityDay; busiest: number; className?: string }) {
  const label = `${formatDateKey(day.date, { month: 'short', day: 'numeric', year: 'numeric' })}: ${tasksText(day.completedTasks)}, ${formatDuration(day.focusSeconds)}`
  return <span
    data-day={day.date}
    aria-label={label}
    role="img"
    className={cn('block aspect-square w-full transition-[outline-color] hover:outline hover:outline-2 hover:outline-foreground/60', day.date > todayKey() && 'opacity-40', className)}
    style={{ backgroundColor: heatColor(COLORS[measure], valueOf(day, measure) / busiest) }}
    onPointerOver={(event) => onHover(day, event.currentTarget)}
  />
}

function busiestDay(days: readonly DailyActivityDay[], measure: Measure): number {
  return Math.max(1, ...days.map((day) => valueOf(day, measure)))
}

/** One column per week, Monday at the top. */
function YearGrid({ days, measure, onHover }: GridProps) {
  const scroller = useRef<HTMLDivElement>(null)
  const weeks = Array.from({ length: Math.ceil(days.length / 7) }, (_, index) => days.slice(index * 7, index * 7 + 7))
  const busiest = busiestDay(days, measure)
  useEffect(() => { if (scroller.current) scroller.current.scrollLeft = scroller.current.scrollWidth }, [days])
  return <div ref={scroller} className="overflow-x-auto p-0.5">
    <div className="grid min-w-[640px] gap-[3px]" style={{ gridTemplateColumns: `repeat(${weeks.length}, minmax(0, 1fr))` }}>
      {weeks.map((week, index) => {
        const firstOfMonth = week.find((day) => day.date.endsWith('-01'))
        return <div key={week[0]?.date ?? index} className="grid grid-cols-[minmax(0,1fr)] content-start gap-[3px]">
          <span className="h-4 whitespace-nowrap text-[10px] text-subtle-foreground">{firstOfMonth && index < weeks.length - 2 && formatDateKey(firstOfMonth.date, { month: 'short' })}</span>
          {week.map((day) => <DaySquare key={day.date} day={day} measure={measure} busiest={busiest} onHover={onHover} className="rounded-[3px]" />)}
        </div>
      })}
    </div>
  </div>
}

function MonthGrid({ days, measure, onHover }: GridProps) {
  const today = todayKey()
  const busiest = busiestDay(days, measure)
  return <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` }}>
    {days.map((day) => <div key={day.date} className="grid gap-1 text-center text-[10px] tabular-nums text-subtle-foreground">
      <span aria-hidden="true">{formatDateKey(day.date, { weekday: 'narrow' })}</span>
      <DaySquare day={day} measure={measure} busiest={busiest} onHover={onHover} className="rounded-[6px]" />
      <span aria-hidden="true" className={cn(day.date === today && 'font-semibold text-foreground')}>{Number(day.date.slice(8))}</span>
    </div>)}
  </div>
}
