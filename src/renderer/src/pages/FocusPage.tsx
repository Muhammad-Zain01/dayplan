import { TodayActivities } from '@/modules/focus/ActivityHistory'
import { PREFERENCES_CHANGED, presets, useActivities } from '@/modules/focus/ActivityDialog'
import { TimerDial } from '@/modules/focus/TimerDial'
import { useEffect, useState } from 'react'
import { CheckCircle2, Clock3, Coffee, Minus, Pause, Play, Plus, Settings2, Square, Timer } from 'lucide-react'
import {
  DEFAULT_FOCUS_TIMER_PREFERENCES,
  FOCUS_TIMER_DURATION_LIMITS,
  type FocusDashboardMetrics,
  type FocusTimerPreferences,
  type FocusTimerSnapshot,
} from '../../../shared/domain'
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

export function FocusPage({ metrics, onMetricsRefresh }: { metrics: FocusDashboardMetrics | null; onMetricsRefresh: () => Promise<void> }) {
  const [commandError, setCommandError] = useState<string | null>(null)
  const openActivity = useActivities()
  const snapshot = useFocusTimer(setCommandError)
  const confirm = useConfirm()
  const [preferences, setPreferences] = useState<FocusTimerPreferences>(DEFAULT_FOCUS_TIMER_PREFERENCES)
  const [preferencesLoaded, setPreferencesLoaded] = useState(false)
  const [mode, setMode] = useState<'focus' | 'break'>('focus')
  const [range, setRange] = useState<7 | 30 | 90>(7)
  const [busy, setBusy] = useState(false)
  const [finished, setFinished] = useState(() => sessionStorage.getItem('finishedSession'))
  const [settingsOpen, setSettingsOpen] = useState(false)

  useEffect(() => {
    let active = true
    const load = (): void => {
      void window.dayplan
        .getFocusTimerPreferences()
        .then((loaded) => {
          if (active) setPreferences(loaded)
        })
        .catch((caught: unknown) => {
          if (active) setCommandError(caught instanceof Error ? caught.message : 'Timer preferences could not be loaded.')
        })
        .finally(() => {
          if (active) setPreferencesLoaded(true)
        })
    }
    load()
    window.addEventListener(PREFERENCES_CHANGED, load)
    return () => {
      active = false
      window.removeEventListener(PREFERENCES_CHANGED, load)
    }
  }, [snapshot?.sessionId])

  useEffect(() => {
    const interval = window.setInterval(() => {
      void onMetricsRefresh().catch((caught: unknown) =>
        setCommandError(caught instanceof Error ? caught.message : 'Focus history could not be refreshed.'),
      )
    }, 60_000)
    return () => window.clearInterval(interval)
  }, [onMetricsRefresh])

  const active = snapshot?.status === 'running' || snapshot?.status === 'paused'
  const running = snapshot?.status === 'running'
  const kind = active ? (snapshot?.kind ?? 'focus') : mode
  const color = kind === 'break' ? 'var(--chart-tasks)' : 'var(--chart-focus)'
  const progress = active && snapshot && snapshot.targetSeconds > 0 ? snapshot.elapsedSeconds / snapshot.targetSeconds : 0
  const plannedMinutes = mode === 'break' ? preferences.breakMinutes : preferences.focusMinutes
  const clock = active && snapshot ? formatClock(snapshot.remainingSeconds) : formatClock(plannedMinutes * 60)
  const limits = kind === 'break' ? FOCUS_TIMER_DURATION_LIMITS.break : FOCUS_TIMER_DURATION_LIMITS.focus
  const statusText =
    snapshot?.status === 'running'
      ? kind === 'break'
        ? 'On a break'
        : 'Focusing'
      : snapshot?.status === 'paused'
        ? 'Paused'
        : snapshot?.status === 'completed' && finished !== snapshot.sessionId
          ? 'Session complete'
          : snapshot?.status === 'ended_early'
            ? `Ended · ${formatDuration(snapshot.elapsedSeconds)} focused`
            : 'Ready'
  const history = summarizeSeries(
    (metrics?.recentFocusTime ?? []).map((entry) => ({ date: entry.date, value: entry.seconds })),
    range,
  )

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
    if (
      !Number.isInteger(next.focusMinutes) ||
      next.focusMinutes < FOCUS_TIMER_DURATION_LIMITS.focus.min ||
      next.focusMinutes > FOCUS_TIMER_DURATION_LIMITS.focus.max
    )
      throw new Error('Focus interval must be a whole number from 1 to 240 minutes.')
    if (
      !Number.isInteger(next.breakMinutes) ||
      next.breakMinutes < FOCUS_TIMER_DURATION_LIMITS.break.min ||
      next.breakMinutes > FOCUS_TIMER_DURATION_LIMITS.break.max
    )
      throw new Error('Break length must be a whole number from 1 to 120 minutes.')
    setPreferences(await window.dayplan.setFocusTimerPreferences(next))
  }

  function start(): void {
    if (mode === 'focus') return openActivity({ minutes: preferences.focusMinutes })
    void runCommand(async () => {
      await savePreferences(preferences)
      return window.dayplan.startBreakTimer(preferences.breakMinutes)
    })
  }

  async function endTimer(): Promise<void> {
    const accepted = await confirm({
      title: 'End this session?',
      description: 'Focused time so far will still be saved.',
      confirmLabel: 'End session',
    })
    if (accepted) await runCommand(() => window.dayplan.endFocusTimer())
  }

  function adjustRemaining(deltaMinutes: number): void {
    if (!snapshot) return
    const next = Math.min(limits.max, Math.max(limits.min, Math.ceil(snapshot.remainingSeconds / 60) + deltaMinutes))
    void runCommand(() => window.dayplan.setFocusTimerRemaining(next))
  }

  return (
    <div className="animate-rise">
      <PageHeader
        title="Focus"
        actions={
          <Button variant="outline" onClick={() => setSettingsOpen(true)}>
            <Settings2 size={14} />
            Defaults
          </Button>
        }
      />

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.35fr)_minmax(300px,1fr)]">
        <Card>
          <div className="flex min-h-[420px] flex-col items-center justify-center px-6 py-7">
            {!active && (
              <Segmented
                label="Session type"
                value={mode}
                onChange={setMode}
                options={[
                  {
                    value: 'focus',
                    label: (
                      <>
                        <Timer size={13} />
                        Focus
                      </>
                    ),
                  },
                  {
                    value: 'break',
                    label: (
                      <>
                        <Coffee size={13} />
                        Break
                      </>
                    ),
                  },
                ]}
              />
            )}
            {active && (
              <div className="inline-flex h-[34px] items-center gap-2 rounded-full bg-secondary px-3 text-xs font-medium">
                <span className={cn('h-2 w-2 rounded-full', running ? 'live-dot bg-success text-success' : 'bg-warning')} />
                {statusText}
              </div>
            )}

            <div className="my-6">
              <TimerDial progress={progress} color={color} running={running}>
                <div className={cn('tabular text-[50px] font-semibold leading-none tracking-[-0.05em]', snapshot?.status === 'paused' && 'animate-pulse')} aria-live="off">
                  {snapshot ? clock : '--:--'}
                </div>
                <div className="mt-2.5 text-xs text-muted-foreground">{active ? `of ${formatDuration(snapshot?.targetSeconds ?? 0)}` : statusText}</div>
              </TimerDial>
            </div>

            {active && kind === 'focus' && snapshot?.sessionId && (
              <button
                type="button"
                title="Change activity"
                className={cn('mb-3 max-w-full truncate rounded-lg px-2.5 py-1 text-sm font-medium transition-colors hover:bg-accent', !snapshot.activity && 'text-primary')}
                onClick={() => openActivity({ ...snapshot, sessionId: snapshot.sessionId ?? '' })}
              >
                {snapshot.activity || 'Add activity'}
              </button>
            )}
            {active && (
              <div className="mb-5 flex items-center gap-1">
                <Button size="icon" variant="ghost" className="h-7 w-7 rounded-full" disabled={busy} aria-label="Remove 5 minutes" title="−5 min" onClick={() => adjustRemaining(-5)}>
                  <Minus size={13} />
                </Button>
                <span className="w-12 text-center text-[11px] font-medium text-muted-foreground">5 min</span>
                <Button size="icon" variant="ghost" className="h-7 w-7 rounded-full" disabled={busy} aria-label="Add 5 minutes" title="+5 min" onClick={() => adjustRemaining(5)}>
                  <Plus size={13} />
                </Button>
              </div>
            )}
            {!active && (
              <div
                className="mb-6 flex max-w-[360px] flex-wrap justify-center gap-1.5"
                role="group"
                aria-label={mode === 'break' ? 'Break length' : 'Focus length'}
              >
                {(mode === 'break' ? [5, 10, 15, 20] : (preferences.favorites ?? presets)).map((minutes) => {
                  const selected = plannedMinutes === minutes
                  return (
                    <button
                      key={minutes}
                      type="button"
                      aria-pressed={selected}
                      disabled={busy || !preferencesLoaded}
                      onClick={() => {
                        setBusy(true)
                        void savePreferences({ ...preferences, [mode === 'break' ? 'breakMinutes' : 'focusMinutes']: minutes })
                          .catch(() => setCommandError('Could not save duration.'))
                          .finally(() => setBusy(false))
                      }}
                      className={cn(
                        'h-8 min-w-12 rounded-full border px-3 text-xs font-medium transition-[background-color,border-color,color,transform] duration-150 active:scale-95',
                        selected
                          ? 'border-transparent bg-foreground text-background'
                          : 'border-border bg-card text-muted-foreground hover:border-border-strong hover:text-foreground',
                      )}
                    >
                      {minutes}m
                    </button>
                  )
                })}
                <button
                  type="button"
                  className="h-8 rounded-full border border-border px-3 text-xs hover:bg-secondary"
                  onClick={() => setSettingsOpen(true)}
                >
                  Custom
                </button>
              </div>
            )}
            {!active && mode === 'focus' && snapshot?.kind === 'focus' && snapshot.status === 'completed' && finished !== snapshot.sessionId && (
              <div className="mb-4 flex max-w-full flex-wrap justify-center gap-2 text-xs">
                <button
                  className="max-w-full truncate rounded-full bg-primary-soft px-3 py-2 text-primary"
                  disabled={busy}
                  onClick={() => void runCommand(() => window.dayplan.startFocusTimer(preferences.focusMinutes, snapshot.activity, snapshot.taskId))}
                >
                  Continue {snapshot.activity || 'focus'}
                </button>
                <button onClick={() => openActivity({ prompt: true, minutes: preferences.focusMinutes })}>New activity</button>
                <button disabled={busy} onClick={() => void runCommand(() => window.dayplan.startFocusTimer(preferences.focusMinutes))}>
                  Blank
                </button>
                <button disabled={busy} onClick={() => void runCommand(() => window.dayplan.startBreakTimer(preferences.breakMinutes))}>
                  Take a break
                </button>
                <button
                  onClick={() => {
                    setFinished(snapshot.sessionId)
                    sessionStorage.setItem('finishedSession', snapshot.sessionId ?? '')
                  }}
                >
                  Finish
                </button>
              </div>
            )}

            <div className="flex items-center gap-2">
              {active ? (
                <>
                  <Button
                    size="lg"
                    className="min-w-36 rounded-full"
                    disabled={busy}
                    onClick={() => void runCommand(() => (running ? window.dayplan.pauseFocusTimer() : window.dayplan.resumeFocusTimer()))}
                  >
                    {running ? <Pause size={16} /> : <Play size={16} />}
                    {running ? 'Pause' : 'Resume'}
                  </Button>
                  <Button size="lg" variant="ghost" className="rounded-full" disabled={busy} onClick={() => void endTimer()}>
                    <Square size={13} />
                    End
                  </Button>
                </>
              ) : (
                <Button size="lg" className="min-w-44 rounded-full" disabled={busy || !snapshot || !preferencesLoaded} onClick={start}>
                  <Play size={16} />
                  Start {mode === 'break' ? 'break' : 'focus'}
                </Button>
              )}
            </div>
            {!active && mode === 'focus' && preferences.startMode && preferences.startMode !== 'ask' && (
              <button
                className="mt-3 text-xs text-muted-foreground"
                onClick={() => openActivity({ minutes: preferences.focusMinutes, prompt: true })}
              >
                Choose activity…
              </button>
            )}
            {commandError && (
              <Notice tone="error" className="mt-5 max-w-sm">
                {commandError}
              </Notice>
            )}
          </div>
        </Card>

        <div className="grid grid-rows-[auto_auto_1fr] gap-4">
          <div className="stagger grid grid-cols-2 gap-3">
            <MetricTile label="Today" value={metrics?.todaySeconds} format={formatDuration} icon={Clock3} tone="focus" loading={metrics === null} />
            <MetricTile label="Sessions done" value={metrics?.todayCompletedSessions} icon={CheckCircle2} tone="success" loading={metrics === null} />
          </div>
          <Card className="p-5">
            <h2 className="text-xs font-medium text-muted-foreground">Today by hour</h2>
            <div className="mt-4">
              <HourlyFocusChart metrics={metrics} height={145} />
            </div>
          </Card>
          <TodayActivities target={preferences.dailyTarget} />
        </div>
      </div>

      <Card className="mt-4 p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-xs font-medium text-muted-foreground">Daily focus</h2>
            <div className="mt-1.5 flex items-baseline gap-2 text-lg font-semibold tracking-[-0.02em]">
              {formatDuration(history.total)}
              <span className="text-xs font-medium text-muted-foreground">avg {formatDuration(history.average)} / day</span>
            </div>
          </div>
          <Segmented
            size="sm"
            label="Daily focus range"
            value={range}
            onChange={setRange}
            options={[
              { value: 7, label: '7d' },
              { value: 30, label: '30d' },
              { value: 90, label: '90d' },
            ]}
          />
        </div>
        <div className="mt-4">
          <DailyFocusChart summary={history} days={range} height={200} />
        </div>
      </Card>

      <FocusTimerSettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} preferences={preferences} onSave={savePreferences} />
    </div>
  )
}
