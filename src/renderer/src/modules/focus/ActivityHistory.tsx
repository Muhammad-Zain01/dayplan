import { useState } from 'react'
import type { FocusCalendarBlock, ReadSource } from '../../../../shared/domain'
import { activityColor, groupActivities, secondsOf } from '../../../../shared/activityReport'
import { addIntervalToLocalHours } from '../../../../shared/focusAggregation'
import { addLocalDays, startOfLocalDay } from '../../../../shared/period'
import { Dialog, DialogContent, DialogHeader } from '@/components/ui/dialog'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { formatDuration, formatHour, todayKey } from '@/lib/format'
import { cn } from '@/lib/utils'
import { useFocusCalendar } from '../calendar/useFocusCalendar'
import { useActivities } from './ActivityDialog'

export function precise(seconds: number) {
  const s = Math.round(seconds)
  return (
    [
      Math.floor(s / 3600) ? Math.floor(s / 3600) + 'h' : '',
      Math.floor((s % 3600) / 60) ? Math.floor((s % 3600) / 60) + 'm' : '',
      s % 60 ? (s % 60) + 's' : '',
    ]
      .filter(Boolean)
      .join(' ') || '0m'
  )
}
export function clockTime(instant: string, military = localStorage.getItem('calendar24') === 'true') {
  return new Date(instant).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hourCycle: military ? 'h23' : 'h12' })
}
export function History({ blocks, source }: { blocks: readonly FocusCalendarBlock[]; source: ReadSource }) {
  const open = useActivities()
  const [limit, setLimit] = useState(100)
  return (
    <div className="max-h-72 overflow-y-auto divide-y divide-border">
      {!blocks.length && <p className="py-4 text-xs text-muted-foreground">No intervals recorded.</p>}
      {blocks
        .slice(-limit)
        .reverse()
        .map((b) => (
          <div key={b.intervalId + b.date} className="flex items-center gap-3 py-2 text-xs">
            <span className="min-w-0 flex-1">
              <strong className="block truncate font-medium" title={b.activity}>
                {b.kind === 'break' ? 'Break' : b.activity || 'Unlabeled'}
              </strong>
              <span className="text-muted-foreground">
                {b.date} · {clockTime(b.start)} – {b.open ? 'now' : clockTime(b.end)}
                {b.taskId ? ' · Todoist' : ''}
              </span>
            </span>
            <span className="tabular-nums">{precise(secondsOf(b))}</span>
            {source === 'local' && b.kind === 'focus' && (
              <Button size="sm" variant="ghost" onClick={() => open(b)}>
                Edit
              </Button>
            )}
          </div>
        ))}
      {blocks.length > limit && (
        <Button variant="ghost" size="sm" onClick={() => setLimit(limit + 100)}>
          Show earlier intervals
        </Button>
      )}
    </div>
  )
}
export function DayHistory({ date, hour, source, close }: { date: string; hour?: number; source: ReadSource; close: () => void }) {
  const { range, error } = useFocusCalendar(date, addLocalDays(date, 1), source)
  const blocks = range?.blocks.filter((b) => {
    if (b.kind !== 'focus') return false
    if (hour === undefined) return true
    const hours = Array.from({ length: 24 }, (_, hour) => ({ hour, seconds: 0 }))
    addIntervalToLocalHours({ startedAt: b.start, endedAt: b.end }, startOfLocalDay(date), new Date(b.end), hours)
    return Boolean(hours[hour]?.seconds)
  })
  return (
    <Dialog
      open
      onOpenChange={(v) => {
        if (!v) close()
      }}
    >
      <DialogContent>
        <DialogHeader
          title={date + (hour === undefined ? '' : ' · ' + formatHour(hour))}
          description="Focus intervals · Full interval lengths for this day"
        />
        <div className="p-5">{blocks ? <History blocks={blocks} source={source} /> : error || 'Loading…'}</div>
      </DialogContent>
    </Dialog>
  )
}

const UNLABELED_COLOR = 'var(--priority-4)'

export function activityBarColor(name: string): string {
  return name ? activityColor(name) : UNLABELED_COLOR
}

/** Named activities are drawn against the longest named one, so a lot of unlabeled time doesn't shrink them. */
export function ActivityBars({ blocks, limit = Infinity, onSelect }: { blocks: readonly FocusCalendarBlock[]; limit?: number; onSelect?: (name: string) => void }) {
  const groups = groupActivities(blocks)
  const total = groups.reduce((sum, group) => sum + group.seconds, 0)
  const longest = groups[0]?.seconds || 1
  if (!groups.length) return <p className="text-xs text-muted-foreground">Start a focus session to see the breakdown.</p>
  return (
    <ul className="grid gap-1">
      {groups.slice(0, limit).map((group) => {
        const name = group.name || 'Unlabeled'
        const row = (
          <>
            <span className={cn('truncate', !group.name && 'text-muted-foreground')}>{name}</span>
            <span className="h-2 overflow-hidden rounded-full bg-[var(--chart-track)]">
              <span
                className="chart-bar-x block h-full rounded-full"
                style={{ width: `${Math.min(1, group.seconds / longest) * 100}%`, background: activityBarColor(group.name) }}
              />
            </span>
            <span className="text-right font-medium tabular-nums">{formatDuration(group.seconds)}</span>
            <span className="text-right tabular-nums text-muted-foreground">{Math.round((group.seconds / (total || 1)) * 100)}%</span>
          </>
        )
        const layout = 'grid w-full grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)_64px_36px] items-center gap-3 py-1.5 text-left text-xs'
        return (
          <li key={group.name} title={name}>
            {onSelect ? (
              <button type="button" className={cn(layout, '-mx-2 w-[calc(100%+16px)] rounded-lg px-2 transition-colors hover:bg-accent')} onClick={() => onSelect(group.name)}>
                {row}
              </button>
            ) : (
              <div className={layout}>{row}</div>
            )}
          </li>
        )
      })}
    </ul>
  )
}
export function TodayActivities({ target = 0 }: { target?: number | undefined }) {
  const date = todayKey()
  const { range, error } = useFocusCalendar(date, addLocalDays(date, 1), 'local')
  const [open, setOpen] = useState(false)
  return (
    <Card className="grid content-start gap-3 p-5">
      <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
        <h2>Today's activities</h2>
        <button className="text-primary" onClick={() => setOpen(true)}>
          View history
        </button>
      </div>
      {target > 0 && (
        <div className="flex items-center gap-3 text-xs">
          <progress className="h-2 flex-1 accent-primary" aria-label="Daily target" max={target * 60} value={range?.totals.focusSeconds ?? 0} />
          {formatDuration(range?.totals.focusSeconds ?? 0)} / {formatDuration(target * 60)}
        </div>
      )}
      {range ? <div className="max-h-40 overflow-y-auto"><ActivityBars blocks={range.blocks} /></div> : <p className="text-xs">{error || 'Loading…'}</p>}
      {open && <DayHistory date={date} source="local" close={() => setOpen(false)} />}
    </Card>
  )
}
