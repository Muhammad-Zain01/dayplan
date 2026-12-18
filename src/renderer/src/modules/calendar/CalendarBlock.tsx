import type { FocusCalendarBlock } from '../../../../shared/domain'
import { formatDuration } from '@/lib/format'
import { cn } from '@/lib/utils'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'

const time = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' })
const STATUS = { running: 'Running', paused: 'Paused', completed: 'Completed', ended_early: 'Ended early' } as const

function blockSeconds(block: FocusCalendarBlock): number {
  return Math.floor((new Date(block.end).getTime() - new Date(block.start).getTime()) / 1000)
}

function blockLength(block: FocusCalendarBlock): string {
  const seconds = blockSeconds(block)
  return seconds < 60 ? `${seconds}s` : formatDuration(seconds)
}

function spokenLength(block: FocusCalendarBlock): string {
  const seconds = blockSeconds(block)
  if (seconds < 60) return `${seconds} seconds`
  const minutes = Math.round(seconds / 60)
  const hours = Math.floor(minutes / 60)
  const parts = [hours ? `${hours} ${hours === 1 ? 'hour' : 'hours'}` : '', minutes % 60 ? `${minutes % 60} ${minutes % 60 === 1 ? 'minute' : 'minutes'}` : '']
  return parts.filter(Boolean).join(' ')
}

export function CalendarBlock({ block, top, height }: { block: FocusCalendarBlock; top: number; height: number }) {
  const label = block.kind === 'focus' ? 'Focus' : 'Break'
  const start = time.format(new Date(block.start))
  const end = block.open ? 'now' : time.format(new Date(block.end))
  const color = block.kind === 'focus' ? 'var(--chart-focus)' : 'var(--chart-tasks)'

  return <Popover>
    <PopoverTrigger asChild>
      <button
        type="button"
        data-calendar-block={block.kind}
        aria-label={`${label}, ${start} to ${end}, ${spokenLength(block)}`}
        className="absolute inset-x-1 z-10 flex flex-col items-stretch justify-start overflow-hidden rounded-[6px] border-l-[3px] px-1.5 pt-px text-left text-[11px] leading-4 transition-[filter] hover:brightness-95 focus-visible:z-20 data-[state=open]:z-20 dark:hover:brightness-125"
        style={{ top, height, borderColor: color, backgroundColor: `color-mix(in srgb, ${color} ${block.kind === 'focus' ? 22 : 14}%, var(--card))`, color: `color-mix(in srgb, ${color} 72%, var(--foreground))` }}
      >
        {height >= 16 && <span className="flex items-center gap-1 truncate font-medium">
          {block.open && <span className="live-dot h-1.5 w-1.5 shrink-0 rounded-full bg-current" />}
          <span className="truncate">{label}{height < 34 && ` · ${blockLength(block)}`}</span>
        </span>}
        {height >= 34 && <span className="block truncate opacity-85">{start} – {end}</span>}
      </button>
    </PopoverTrigger>
    <PopoverContent side="right" align="start" collisionPadding={12} className="w-56 p-3">
      <div className="flex items-center gap-2 text-[13px] font-semibold"><span className="h-2.5 w-2.5 rounded-[3px]" style={{ backgroundColor: color }} />{label}</div>
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-xs">
        {([['Status', STATUS[block.sessionStatus]], ['Start', start], ['End', block.open ? 'Still running' : end], ['Length', blockLength(block)]] as const).map(([term, value]) => <div key={term} className="contents"><dt className="text-muted-foreground">{term}</dt><dd className="text-right font-medium tabular-nums">{value}</dd></div>)}
      </dl>
    </PopoverContent>
  </Popover>
}

export function BlockLegend({ className }: { className?: string }) {
  return <div className={cn('flex items-center gap-3 text-[11px] text-muted-foreground', className)}>
    <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-[3px] bg-[var(--chart-focus)]" />Focus</span>
    <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-[3px] bg-[var(--chart-tasks)]" />Break</span>
  </div>
}
