import type { FocusCalendarBlock } from '../../../../shared/domain'
import { useState } from 'react'
import { activityColor, secondsOf } from '../../../../shared/activityReport'
import { Button } from '@/components/ui/button'
import { useReadSource } from '../sources/ReadSourceContext'
import { clockTime, precise } from '../focus/ActivityHistory'
import { useActivities } from '../focus/ActivityDialog'
import { cn } from '@/lib/utils'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'

const STATUS = { running: 'Running', paused: 'Paused', completed: 'Completed', ended_early: 'Ended early' } as const

function spokenLength(block: FocusCalendarBlock): string {
  const seconds = secondsOf(block)
  if (seconds < 60) return `${seconds} seconds`
  const minutes = Math.round(seconds / 60)
  const hours = Math.floor(minutes / 60)
  const parts = [
    hours ? `${hours} ${hours === 1 ? 'hour' : 'hours'}` : '',
    minutes % 60 ? `${minutes % 60} ${minutes % 60 === 1 ? 'minute' : 'minutes'}` : '',
  ]
  return parts.filter(Boolean).join(' ')
}

export function CalendarBlock({
  block,
  top,
  height,
  military,
  single,
}: {
  block: FocusCalendarBlock
  top: number
  height: number
  military: boolean
  single: boolean
}) {
  const { source } = useReadSource()
  const openActivity = useActivities()
  const [open, setOpen] = useState(false)
  const label = block.kind === 'focus' ? block.activity || 'Focus' : 'Break'
  const start = clockTime(block.start, military)
  const end = block.open ? 'now' : clockTime(block.end, military)
  const color = block.kind === 'focus' ? activityColor(block.activity) : 'var(--chart-tasks)'
  const length = precise(secondsOf(block))
  const fields = [
    ['Status', STATUS[block.sessionStatus]],
    ['Interval', start + ' – ' + end],
    ['Length', length],
  ]
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          data-calendar-block={block.kind}
          title={label + ' · ' + start + ' – ' + end + ' · ' + length}
          aria-label={`${label}, ${start} to ${end}, ${spokenLength(block)}`}
          className="absolute inset-x-1 z-10 flex flex-col items-stretch justify-start overflow-hidden rounded-[6px] border-l-[3px] px-1.5 pt-px text-left text-[11px] leading-4 transition-[filter] hover:brightness-95 focus-visible:z-20 data-[state=open]:z-20 dark:hover:brightness-125"
          style={{
            top,
            height,
            borderColor: color,
            backgroundColor: `color-mix(in srgb, ${color} ${block.kind === 'focus' ? 22 : 14}%, var(--card))`,
            color: `color-mix(in srgb, ${color} 72%, var(--foreground))`,
          }}
        >
          {height >= 16 && (
            <span className="flex items-center gap-1 truncate font-medium">
              {block.open && <span className="live-dot h-1.5 w-1.5 shrink-0 rounded-full bg-current" />}
              <span className="truncate">
                {label}
                {` · ${length}`}
                {single && height < 34 && ` · ${start} – ${end}`}
              </span>
            </span>
          )}
          {height >= 34 && (
            <span className="block truncate opacity-85">
              {start} – {end}
            </span>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent side="right" align="start" collisionPadding={12} className="w-80 max-h-[80vh] overflow-auto break-words p-4">
        <div className="flex items-center gap-2 text-[13px] font-semibold [overflow-wrap:anywhere]">
          <span className="h-2.5 w-2.5 rounded-[3px]" style={{ backgroundColor: color }} />
          {label}
        </div>
        <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-xs">
          {fields.map(([term, value]) => (
            <div key={term} className="contents">
              <dt className="text-muted-foreground">{term}</dt>
              <dd className="text-right font-medium tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
        {block.kind === 'focus' && source === 'local' && (
          <div className="mt-3 flex gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setOpen(false)
                openActivity(block)
              }}
            >
              Edit activity
            </Button>
            <Button
              size="sm"
              onClick={() => {
                setOpen(false)
                openActivity({
                  activity: block.activity ?? '',
                  ...(block.taskId && { taskId: block.taskId }),
                  minutes: Math.min(240, Math.ceil((block.session?.target ?? 1800) / 60)),
                  prompt: true,
                  navigate: true,
                })
              }}
            >
              Start again
            </Button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  )
}

export function BlockLegend({ className }: { className?: string }) {
  return (
    <div className={cn('flex items-center gap-3 text-[11px] text-muted-foreground', className)}>
      <span className="flex items-center gap-1.5">
        <span className="h-2.5 w-2.5 rounded-[3px] bg-[var(--chart-focus)]" />
        Focus
      </span>
      <span className="flex items-center gap-1.5">
        <span className="h-2.5 w-2.5 rounded-[3px] bg-[var(--chart-tasks)]" />
        Break
      </span>
    </div>
  )
}
