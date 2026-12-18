import { useState } from 'react'
import { ArrowRight, CalendarClock, CalendarDays, CheckCircle2, CircleAlert, ListTodo, Pause, Play, Plus, Timer } from 'lucide-react'
import type { DashboardMetrics, FocusDashboardMetrics, FocusTimerSnapshot, TodoistProject, TodoistTask } from '../../../shared/domain'
import { ColumnChart } from '@/components/charts/ColumnChart'
import { Delta, ProgressRing } from '@/components/charts/ChartParts'
import { EmptyState } from '@/components/EmptyState'
import { MetricTile } from '@/components/MetricTile'
import { PageHeader } from '@/components/PageHeader'
import { TaskRow } from '@/components/TaskRow'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { useFocusTimer } from '@/hooks/useFocusTimer'
import { formatClock, formatDateKey, formatDuration } from '@/lib/format'
import { summarizeSeries } from '@/lib/seriesSummary'
import { cn } from '@/lib/utils'
import { HomeGoalsCard } from '@/modules/goals/HomeGoalsCard'
import type { AppSection } from '../../../shared/domain'

interface DashboardPageProps {
  metrics: DashboardMetrics | null
  focusMetrics: FocusDashboardMetrics | null
  loading: boolean
  ownerName: string
  projects: TodoistProject[]
  onNavigate: (section: AppSection) => void
  onCreate: () => void
  onEdit: (task: TodoistTask) => void
  onComplete: (task: TodoistTask) => Promise<void>
  onReopen: (task: TodoistTask) => Promise<void>
  onDelete: (task: TodoistTask) => Promise<void>
}

export function DashboardPage({ metrics, focusMetrics, loading, ownerName, projects, onNavigate, onCreate, onEdit, onComplete, onReopen, onDelete }: DashboardPageProps) {
  const hour = new Date().getHours()
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'
  const firstName = ownerName.trim().split(/\s+/)[0]
  const dateText = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric' }).format(new Date())
  const remainingToday = metrics ? metrics.dueToday + metrics.overdue : 0
  const plannedToday = metrics ? metrics.completedToday + remainingToday : 0
  const projectName = (task: TodoistTask): string | undefined => projects.find((project) => project.id === task.project_id)?.name

  return <div className="animate-rise">
    <PageHeader meta={dateText} title={`${greeting}${firstName ? `, ${firstName}` : ''}`} actions={<Button onClick={onCreate}><Plus size={15} />Add task</Button>} />

    <div className="stagger grid grid-cols-2 gap-3 xl:grid-cols-4">
      <MetricTile label="Due today" value={metrics?.dueToday} icon={CalendarDays} tone="primary" loading={loading} onClick={() => onNavigate('today')} />
      <MetricTile label="Overdue" value={metrics?.overdue} icon={CircleAlert} tone={metrics?.overdue ? 'danger' : 'neutral'} loading={loading} onClick={() => onNavigate('today')} />
      <MetricTile label="Done today" value={metrics?.completedToday} icon={CheckCircle2} tone="success" loading={loading}
        footer={plannedToday > 0 && <div className="flex items-center gap-2"><div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--chart-track)]"><div className="h-full rounded-full bg-success transition-[width] duration-700 ease-[var(--ease-out-soft)]" style={{ width: `${(metrics?.completedToday ?? 0) / plannedToday * 100}%` }} /></div><span className="tabular text-[11px] text-muted-foreground">{metrics?.completedToday}/{plannedToday}</span></div>} />
      <MetricTile label="Open tasks" value={metrics?.openTasks} icon={ListTodo} loading={loading} onClick={() => onNavigate('tasks')} />
    </div>

    <div className="mt-4 grid gap-4 md:grid-cols-2">
      <HomeGoalsCard periodType="week" onOpen={() => onNavigate('goals')} />
      <HomeGoalsCard periodType="month" onOpen={() => onNavigate('goals')} />
    </div>

    <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1.55fr)_minmax(300px,1fr)]">
      <Card className="min-w-0">
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><CalendarClock size={15} className="text-muted-foreground" />Up next</CardTitle>
          <Button size="sm" variant="ghost" className="group -mr-2" onClick={() => onNavigate('tasks')}>All tasks<ArrowRight size={13} className="transition-transform group-hover:translate-x-0.5" /></Button>
        </CardHeader>
        <CardContent className="px-3 pb-3">
          {loading && !metrics ? <div className="grid gap-3 p-2.5">{[0, 1, 2, 3].map((item) => <div key={item} className="flex gap-3"><Skeleton className="h-[18px] w-[18px] rounded-full" /><div className="flex-1"><Skeleton className="h-3.5 w-3/5" /><Skeleton className="mt-2 h-3 w-1/4" /></div></div>)}</div>
            : metrics?.upcoming.length ? <div className="stagger">{metrics.upcoming.slice(0, 6).map((task) => <TaskRow key={task.id} task={task} projectName={projectName(task)} onComplete={onComplete} onReopen={onReopen} onEdit={onEdit} onDelete={onDelete} />)}</div>
              : <EmptyState icon={CalendarDays} title="Nothing scheduled" onAction={onCreate} />}
        </CardContent>
      </Card>

      <div className="grid content-start gap-4">
        <FocusCard todaySeconds={focusMetrics?.todaySeconds ?? 0} onOpen={() => onNavigate('focus')} />
        <WeekCard metrics={metrics} onOpen={() => onNavigate('analytics')} />
      </div>
    </div>
  </div>
}

function FocusCard({ todaySeconds, onOpen }: { todaySeconds: number; onOpen: () => void }) {
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const snapshot = useFocusTimer(setError)
  const running = snapshot?.status === 'running'
  const paused = snapshot?.status === 'paused'
  const active = running || paused
  const progress = snapshot && snapshot.targetSeconds > 0 ? snapshot.elapsedSeconds / snapshot.targetSeconds : 0
  const isBreak = snapshot?.kind === 'break'

  async function run(action: () => Promise<FocusTimerSnapshot>): Promise<void> {
    setBusy(true)
    setError(null)
    try { await action() } catch (caught) { setError(caught instanceof Error ? caught.message : 'The timer action could not be completed.') } finally { setBusy(false) }
  }

  return <Card className="relative overflow-hidden">
    {active && <div aria-hidden="true" className="pointer-events-none absolute -right-10 -top-10 h-36 w-36 rounded-full bg-[var(--chart-focus)] opacity-[0.08] blur-2xl" />}
    <div className="flex items-center gap-4 p-4">
      <ProgressRing value={active ? progress : 0} size={64} stroke={5} color={isBreak ? 'var(--chart-tasks)' : 'var(--chart-focus)'} label={active ? `${Math.round(progress * 100)}% of session complete` : 'No active session'}>
        <Timer size={18} className={cn(active ? 'text-[var(--chart-focus)]' : 'text-muted-foreground')} />
      </ProgressRing>
      <div className="min-w-0 flex-1">
        <button type="button" onClick={onOpen} className="text-xs font-medium text-muted-foreground transition-colors hover:text-foreground">{active ? isBreak ? 'Break' : 'Focusing' : 'Focus today'}</button>
        <div className="mt-0.5 text-[24px] font-semibold leading-none tracking-[-0.035em]">{active ? <span className="tabular">{formatClock(snapshot?.remainingSeconds ?? 0)}</span> : formatDuration(todaySeconds)}</div>
        {active && <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-muted-foreground"><span className={cn('h-1.5 w-1.5 rounded-full', running ? 'live-dot bg-success text-success' : 'bg-warning')} />{running ? 'In progress' : 'Paused'} · {formatDuration(todaySeconds)} today</div>}
      </div>
      <div className="flex shrink-0 flex-col gap-1.5">
        {active
          ? <Button size="sm" variant={running ? 'secondary' : 'default'} disabled={busy} aria-label={running ? 'Pause timer' : 'Resume timer'} onClick={() => void run(() => running ? window.dayplan.pauseFocusTimer() : window.dayplan.resumeFocusTimer())}>{running ? <Pause size={13} /> : <Play size={13} />}{running ? 'Pause' : 'Resume'}</Button>
          : <>
            <Button size="sm" disabled={busy || !snapshot} aria-label="Start a 30-minute focus session" onClick={() => void run(() => window.dayplan.startFocusTimer(30))}><Play size={12} />30m</Button>
            <Button size="sm" variant="outline" disabled={busy || !snapshot} aria-label="Start a 60-minute focus session" onClick={() => void run(() => window.dayplan.startFocusTimer(60))}>60m</Button>
          </>}
      </div>
    </div>
    {error && <p role="alert" className="px-4 pb-3 text-[11px] text-destructive">{error}</p>}
  </Card>
}

function WeekCard({ metrics, onOpen }: { metrics: DashboardMetrics | null; onOpen: () => void }) {
  const summary = summarizeSeries((metrics?.recentCompletions ?? []).map((entry) => ({ date: entry.date, value: entry.count })), 7)
  return <button type="button" onClick={onOpen} className="group lift rounded-2xl border border-border bg-card p-4 text-left shadow-card hover:border-border-strong focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring">
    <div className="flex items-start justify-between gap-3">
      <div>
        <div className="text-xs font-medium text-muted-foreground">Completed · 7 days</div>
        <div className="mt-1 flex items-baseline gap-2">
          <span className="text-[24px] font-semibold leading-none tracking-[-0.035em]">{summary.total}</span>
          <Delta value={summary.change} />
        </div>
      </div>
      <ArrowRight size={15} className="mt-0.5 text-subtle-foreground transition-[transform,color] group-hover:translate-x-0.5 group-hover:text-foreground" />
    </div>
    <div className="mt-4">
      <ColumnChart
        compact
        height={56}
        data={summary.entries.map((entry) => ({ key: entry.date, axisLabel: '', title: formatDateKey(entry.date, { weekday: 'long' }), value: entry.value }))}
        color="var(--chart-tasks)"
        label={`${summary.total} tasks completed in the last 7 days`}
        formatValue={String}
      />
      <div className="mt-1.5 flex justify-between text-[10px] text-subtle-foreground">{summary.entries.map((entry) => <span key={entry.date} className="flex-1 text-center">{formatDateKey(entry.date, { weekday: 'narrow' })}</span>)}</div>
    </div>
  </button>
}
