import { useActivities } from '@/modules/focus/ActivityDialog'
import { useState } from 'react'
import { CalendarDays, CheckCircle2, CircleAlert, ListTodo, Pause, Play, Plus, Timer } from 'lucide-react'
import type { AppSection, DashboardMetrics, FocusDashboardMetrics, FocusTimerSnapshot } from '../../../shared/domain'
import { ProgressRing } from '@/components/charts/ChartParts'
import { MetricTile } from '@/components/MetricTile'
import { PageHeader } from '@/components/PageHeader'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { useFocusTimer } from '@/hooks/useFocusTimer'
import { formatClock, formatDuration } from '@/lib/format'
import { cn } from '@/lib/utils'
import { ActivityGridCard } from '@/modules/dashboard/ActivityGridCard'
import { HomeGoalsCard } from '@/modules/goals/HomeGoalsCard'

interface DashboardPageProps {
  metrics: DashboardMetrics | null
  focusMetrics: FocusDashboardMetrics | null
  loading: boolean
  ownerName: string
  onNavigate: (section: AppSection) => void
  onCreate: () => void
}

export function DashboardPage({ metrics, focusMetrics, loading, ownerName, onNavigate, onCreate }: DashboardPageProps) {
  const hour = new Date().getHours()
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'
  const firstName = ownerName.trim().split(/\s+/)[0]
  const dateText = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric' }).format(new Date())
  const remainingToday = metrics ? metrics.dueToday + metrics.overdue : 0
  const plannedToday = metrics ? metrics.completedToday + remainingToday : 0

  return <div className="animate-rise">
    <PageHeader meta={dateText} title={`${greeting}${firstName ? `, ${firstName}` : ''}`} actions={<Button onClick={onCreate}><Plus size={15} />Add task</Button>} />

    <div className="stagger grid grid-cols-2 gap-3 xl:grid-cols-4">
      <MetricTile label="Due today" value={metrics?.dueToday} icon={CalendarDays} tone="primary" loading={loading} onClick={() => onNavigate('today')} />
      <MetricTile label="Overdue" value={metrics?.overdue} icon={CircleAlert} tone={metrics?.overdue ? 'danger' : 'neutral'} loading={loading} onClick={() => onNavigate('today')} />
      <MetricTile label="Done today" value={metrics?.completedToday} icon={CheckCircle2} tone="success" loading={loading}
        footer={plannedToday > 0 && <div className="flex items-center gap-2"><div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--chart-track)]"><div className="h-full rounded-full bg-success transition-[width] duration-700 ease-[var(--ease-out-soft)]" style={{ width: `${(metrics?.completedToday ?? 0) / plannedToday * 100}%` }} /></div><span className="tabular text-[11px] text-muted-foreground">{metrics?.completedToday}/{plannedToday}</span></div>} />
      <MetricTile label="Open tasks" value={metrics?.openTasks} icon={ListTodo} loading={loading} onClick={() => onNavigate('tasks')} />
    </div>

    <div className="mt-4"><ActivityGridCard /></div>

    <div className="mt-4 grid items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
      <HomeGoalsCard periodType="week" onOpen={() => onNavigate('goals')} />
      <HomeGoalsCard periodType="month" onOpen={() => onNavigate('goals')} />
      <div className="md:col-span-2 xl:col-span-1"><FocusCard todaySeconds={focusMetrics?.todaySeconds ?? 0} onOpen={() => onNavigate('focus')} /></div>
    </div>
  </div>
}

function FocusCard({ todaySeconds, onOpen }: { todaySeconds: number; onOpen: () => void }) {
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const openActivity = useActivities()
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
        <button type="button" onClick={onOpen} className="block max-w-full truncate text-xs font-medium text-muted-foreground transition-colors hover:text-foreground">{active ? isBreak ? 'Break' : snapshot?.activity || 'Focusing' : 'Focus today'}</button>
        <div className="mt-0.5 text-[24px] font-semibold leading-none tracking-[-0.035em]">{active ? <span className="tabular">{formatClock(snapshot?.remainingSeconds ?? 0)}</span> : formatDuration(todaySeconds)}</div>
        {active && <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-muted-foreground"><span className={cn('h-1.5 w-1.5 rounded-full', running ? 'live-dot bg-success text-success' : 'bg-warning')} />{running ? 'In progress' : 'Paused'} · {formatDuration(todaySeconds)} today</div>}
      </div>
      <div className="flex shrink-0 flex-col gap-1.5">
        {active
          ? <Button size="sm" variant={running ? 'secondary' : 'default'} disabled={busy} aria-label={running ? 'Pause timer' : 'Resume timer'} onClick={() => void run(() => running ? window.dayplan.pauseFocusTimer() : window.dayplan.resumeFocusTimer())}>{running ? <Pause size={13} /> : <Play size={13} />}{running ? 'Pause' : 'Resume'}</Button>
          : <>
            <Button size="sm" disabled={busy || !snapshot} aria-label="Start a 30-minute focus session" onClick={() => openActivity({ minutes: 30 })}><Play size={12} />30m</Button>
            <Button size="sm" variant="outline" disabled={busy || !snapshot} aria-label="Start a 60-minute focus session" onClick={() => openActivity({ minutes: 60 })}>60m</Button>
          </>}
      </div>
    </div>
    {error && <p role="alert" className="px-4 pb-3 text-[11px] text-destructive">{error}</p>}
  </Card>
}
