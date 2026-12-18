import { useEffect, useState } from 'react'
import { CheckCircle2, Clock3, Coffee, Minus, Pause, Play, Plus, Settings2, Square, Timer } from 'lucide-react'
import { DEFAULT_FOCUS_TIMER_PREFERENCES, FOCUS_TIMER_DURATION_LIMITS, type FocusDashboardMetrics, type FocusTimerPreferences, type FocusTimerSnapshot } from '../../../shared/domain'
import { DailyFocusChart, HourlyFocusChart } from '@/components/analytics/AnalyticsCharts'
import { FocusTimerSettingsDialog } from '@/components/FocusTimerSettingsDialog'
import { MetricTile } from '@/components/MetricTile'
import { PageHeader } from '@/components/PageHeader'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { useConfirm } from '@/components/ui/confirm'
import { Notice } from '@/components/ui/field'
import { Segmented } from '@/components/ui/segmented'
import { useFocusTimer } from '@/hooks/useFocusTimer'
import { formatClock, formatDuration } from '@/lib/format'
import { summarizeSeries } from '@/lib/seriesSummary'
import { cn } from '@/lib/utils'

const FOCUS_PRESETS = [15, 25, 30, 45, 60, 90]
const RING = { size: 280, stroke: 10 }

export function FocusPage({ metrics, onMetricsRefresh }: { metrics: FocusDashboardMetrics | null; onMetricsRefresh: () => Promise<void> }) {
  const [commandError, setCommandError] = useState<string | null>(null)
  const snapshot = useFocusTimer(setCommandError)
  const confirm = useConfirm()
  const [preferences, setPreferences] = useState<FocusTimerPreferences>(DEFAULT_FOCUS_TIMER_PREFERENCES)
  const [preferencesLoaded, setPreferencesLoaded] = useState(false)
  const [mode, setMode] = useState<'focus' | 'break'>('focus')
  const [range, setRange] = useState<7 | 30 | 90>(7)
  const [busy, setBusy] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)

  useEffect(() => {
    let active = true
    void window.dayplan.getFocusTimerPreferences()
      .then((loaded) => { if (active) setPreferences(loaded) })
      .catch((caught: unknown) => { if (active) setCommandError(caught instanceof Error ? caught.message : 'Timer preferences could not be loaded.') })
      .finally(() => { if (active) setPreferencesLoaded(true) })
    return () => { active = false }
  }, [])

  useEffect(() => {
    const interval = window.setInterval(() => {
      void onMetricsRefresh().catch((caught: unknown) => setCommandError(caught instanceof Error ? caught.message : 'Focus history could not be refreshed.'))
    }, 60_000)
    return () => window.clearInterval(interval)
  }, [onMetricsRefresh])

  const active = snapshot?.status === 'running' || snapshot?.status === 'paused'
  const running = snapshot?.status === 'running'
  const kind = active ? snapshot?.kind ?? 'focus' : mode
  const color = kind === 'break' ? 'var(--chart-tasks)' : 'var(--chart-focus)'
  const progress = active && snapshot && snapshot.targetSeconds > 0 ? snapshot.elapsedSeconds / snapshot.targetSeconds : 0
  const plannedMinutes = mode === 'break' ? preferences.breakMinutes : preferences.focusMinutes
  const clock = active && snapshot ? formatClock(snapshot.remainingSeconds) : formatClock(plannedMinutes * 60)
  const limits = kind === 'break' ? FOCUS_TIMER_DURATION_LIMITS.break : FOCUS_TIMER_DURATION_LIMITS.focus
  const statusText = snapshot?.status === 'running' ? (kind === 'break' ? 'On a break' : 'Focusing') : snapshot?.status === 'paused' ? 'Paused' : snapshot?.status === 'completed' ? 'Session complete' : snapshot?.status === 'ended_early' ? `Ended · ${formatDuration(snapshot.elapsedSeconds)} focused` : 'Ready'
  const history = summarizeSeries((metrics?.recentFocusTime ?? []).map((entry) => ({ date: entry.date, value: entry.seconds })), range)

  async function runCommand(command: () => Promise<FocusTimerSnapshot>): Promise<void> {
    setBusy(true)
    setCommandError(null)
    try {
      await command()
    } catch (caught) {
      setCommandError(caught instanceof Error ? caught.message : 'The timer action could not be completed.')
    } finally {
      setBusy(false)
      await onMetricsRefresh().catch(() => undefined)
    }
  }

  async function savePreferences(next: FocusTimerPreferences): Promise<void> {
    if (!Number.isInteger(next.focusMinutes) || next.focusMinutes < FOCUS_TIMER_DURATION_LIMITS.focus.min || next.focusMinutes > FOCUS_TIMER_DURATION_LIMITS.focus.max) throw new Error('Focus interval must be a whole number from 1 to 240 minutes.')
    if (!Number.isInteger(next.breakMinutes) || next.breakMinutes < FOCUS_TIMER_DURATION_LIMITS.break.min || next.breakMinutes > FOCUS_TIMER_DURATION_LIMITS.break.max) throw new Error('Break length must be a whole number from 1 to 120 minutes.')
    setPreferences(await window.dayplan.setFocusTimerPreferences(next))
  }

  function start(): void {
    void runCommand(async () => {
      await savePreferences(preferences)
      return mode === 'break' ? window.dayplan.startBreakTimer(preferences.breakMinutes) : window.dayplan.startFocusTimer(preferences.focusMinutes)
    })
  }

  async function endTimer(): Promise<void> {
    const accepted = await confirm({ title: 'End this session?', description: 'Focused time so far will still be saved.', confirmLabel: 'End session' })
    if (accepted) await runCommand(() => window.dayplan.endFocusTimer())
  }

  function adjustRemaining(deltaMinutes: number): void {
    if (!snapshot) return
    const next = Math.min(limits.max, Math.max(limits.min, Math.ceil(snapshot.remainingSeconds / 60) + deltaMinutes))
    void runCommand(() => window.dayplan.setFocusTimerRemaining(next))
  }

  const radius = (RING.size - RING.stroke) / 2
  const circumference = 2 * Math.PI * radius

  return <div className="animate-rise">
    <PageHeader title="Focus" actions={<Button variant="outline" onClick={() => setSettingsOpen(true)}><Settings2 size={14} />Defaults</Button>} />

    <div className="grid gap-4 xl:grid-cols-[minmax(0,1.35fr)_minmax(300px,1fr)]">
      <Card className="relative overflow-hidden">
        <div aria-hidden="true" className={cn('pointer-events-none absolute left-1/2 top-[42%] h-[360px] w-[360px] -translate-x-1/2 -translate-y-1/2 rounded-full blur-3xl transition-opacity duration-700', running ? 'opacity-[0.12]' : 'opacity-[0.05]')} style={{ backgroundColor: color }} />
        <div className="relative flex min-h-[500px] flex-col items-center justify-center px-6 py-8">
          {!active && <Segmented label="Session type" value={mode} onChange={setMode} options={[{ value: 'focus', label: <><Timer size={13} />Focus</> }, { value: 'break', label: <><Coffee size={13} />Break</> }]} />}
          {active && <div className="inline-flex h-[34px] items-center gap-2 rounded-full bg-secondary px-3 text-xs font-medium"><span className={cn('h-2 w-2 rounded-full', running ? 'live-dot bg-success text-success' : 'bg-warning')} />{statusText}</div>}

          <div className="relative my-7" style={{ width: RING.size, height: RING.size }}>
            <svg width={RING.size} height={RING.size} className="-rotate-90" aria-hidden="true">
              <circle cx={RING.size / 2} cy={RING.size / 2} r={radius} fill="none" stroke="var(--chart-track)" strokeWidth={RING.stroke} />
              <circle cx={RING.size / 2} cy={RING.size / 2} r={radius} fill="none" stroke={color} strokeWidth={RING.stroke} strokeLinecap="round" strokeDasharray={circumference} strokeDashoffset={circumference * (1 - progress)} className="transition-[stroke-dashoffset,stroke] duration-1000 ease-linear" />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <div className={cn('tabular text-[64px] font-semibold leading-none tracking-[-0.05em] transition-opacity', snapshot?.status === 'paused' && 'animate-pulse')} aria-live="off">{snapshot ? clock : '--:--'}</div>
              <div className="mt-3 text-xs text-muted-foreground">{active ? `of ${formatDuration(snapshot?.targetSeconds ?? 0)}` : statusText}</div>
              {active && <div className="mt-3 flex items-center gap-1">
                <Button size="icon" variant="ghost" className="h-7 w-7 rounded-full" disabled={busy} aria-label="Remove 5 minutes" title="−5 min" onClick={() => adjustRemaining(-5)}><Minus size={13} /></Button>
                <span className="w-12 text-center text-[11px] font-medium text-muted-foreground">5 min</span>
                <Button size="icon" variant="ghost" className="h-7 w-7 rounded-full" disabled={busy} aria-label="Add 5 minutes" title="+5 min" onClick={() => adjustRemaining(5)}><Plus size={13} /></Button>
              </div>}
            </div>
          </div>

          {!active && <div className="mb-6 flex flex-wrap justify-center gap-1.5" role="group" aria-label={mode === 'break' ? 'Break length' : 'Focus length'}>
            {(mode === 'break' ? [5, 10, 15, 20] : FOCUS_PRESETS).map((minutes) => {
              const selected = plannedMinutes === minutes
              return <button key={minutes} type="button" aria-pressed={selected} onClick={() => setPreferences((current) => mode === 'break' ? { ...current, breakMinutes: minutes } : { ...current, focusMinutes: minutes })} className={cn('h-8 min-w-12 rounded-full border px-3 text-xs font-medium transition-[background-color,border-color,color,transform] duration-150 active:scale-95', selected ? 'border-transparent bg-foreground text-background' : 'border-border bg-card text-muted-foreground hover:border-border-strong hover:text-foreground')}>{minutes}m</button>
            })}
          </div>}

          <div className="flex items-center gap-2">
            {active ? <>
              <Button size="lg" className="min-w-36 rounded-full" variant={running ? 'secondary' : 'default'} disabled={busy} onClick={() => void runCommand(() => running ? window.dayplan.pauseFocusTimer() : window.dayplan.resumeFocusTimer())}>{running ? <Pause size={16} /> : <Play size={16} />}{running ? 'Pause' : 'Resume'}</Button>
              <Button size="lg" variant="outline" className="rounded-full" disabled={busy} onClick={() => void endTimer()}><Square size={13} />End</Button>
            </> : <Button size="lg" className="min-w-44 rounded-full" disabled={busy || !snapshot || !preferencesLoaded} onClick={start}><Play size={16} />Start {mode === 'break' ? 'break' : 'focus'}</Button>}
          </div>
          {commandError && <Notice tone="error" className="mt-5 max-w-sm">{commandError}</Notice>}
        </div>
      </Card>

      <div className="grid content-start gap-4">
        <div className="stagger grid grid-cols-2 gap-3">
          <MetricTile label="Today" value={metrics?.todaySeconds} format={formatDuration} icon={Clock3} tone="focus" loading={metrics === null} />
          <MetricTile label="Sessions done" value={metrics?.todayCompletedSessions} icon={CheckCircle2} tone="success" loading={metrics === null} />
        </div>
        <Card className="p-5">
          <h2 className="text-xs font-medium text-muted-foreground">Today by hour</h2>
          <div className="mt-4"><HourlyFocusChart metrics={metrics} height={170} /></div>
        </Card>
      </div>
    </div>

    <Card className="mt-4 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xs font-medium text-muted-foreground">Daily focus</h2>
          <div className="mt-1.5 flex items-baseline gap-2 text-lg font-semibold tracking-[-0.02em]">{formatDuration(history.total)}<span className="text-xs font-medium text-muted-foreground">avg {formatDuration(history.average)} / day</span></div>
        </div>
        <Segmented size="sm" label="Daily focus range" value={range} onChange={setRange} options={[{ value: 7, label: '7d' }, { value: 30, label: '30d' }, { value: 90, label: '90d' }]} />
      </div>
      <div className="mt-4"><DailyFocusChart summary={history} days={range} height={200} /></div>
    </Card>

    <FocusTimerSettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} preferences={preferences} onSave={savePreferences} />
  </div>
}
