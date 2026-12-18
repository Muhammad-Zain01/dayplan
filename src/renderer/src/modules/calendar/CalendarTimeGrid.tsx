import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { FocusCalendarBlock } from '../../../../shared/domain'
import { localDateKey } from '../../../../shared/period'
import { formatHour } from '@/lib/format'
import { cn } from '@/lib/utils'
import { CalendarBlock } from './CalendarBlock'
import { DAY_HEIGHT, HOUR_HEIGHT, layoutDayBlocks, minutesIntoDay, minutesToPixels } from './calendarLayout'

const MORNING_HOUR = 7

function NowLine({ now, date }: { now: Date; date: string }) {
  return <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 z-30 flex items-center" style={{ top: minutesToPixels(minutesIntoDay(date, now.toISOString())) }}>
    <span className="-ml-1 h-2 w-2 rounded-full bg-destructive" /><span className="h-0.5 flex-1 bg-destructive" />
  </div>
}

export function useMinuteClock(): Date {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000)
    return () => clearInterval(timer)
  }, [])
  return now
}

/** The scrolling 24-hour grid shared by the week and day views. */
export function CalendarTimeGrid({ days, blocks, corner, header }: { days: readonly string[]; blocks: readonly FocusCalendarBlock[]; corner?: ReactNode; header: ReactNode }) {
  const scroller = useRef<HTMLDivElement>(null)
  const now = useMinuteClock()
  const today = localDateKey(now)
  const firstDay = days[0]

  useEffect(() => {
    const current = new Date()
    const showsToday = days.includes(localDateKey(current))
    const hour = showsToday ? Math.max(MORNING_HOUR, current.getHours() - 1) : MORNING_HOUR
    scroller.current?.scrollTo({ top: hour * HOUR_HEIGHT - 8 })
    // Scroll only when the visible days change, not while a block grows.
  }, [firstDay, days.length])

  const columns = { gridTemplateColumns: `52px repeat(${days.length}, minmax(0, 1fr))` }
  return <div ref={scroller} tabIndex={0} role="region" aria-label="Hours of the day" className="h-[max(380px,calc(100vh-330px))] overflow-y-auto overflow-x-hidden rounded-2xl border border-border bg-card shadow-card">
    <div className="sticky top-0 z-40 grid border-b border-border bg-card" style={columns}>
      <div className="flex items-center justify-center">{corner}</div>
      {header}
    </div>
    <div className="relative grid" style={columns}>
      <div aria-hidden="true" className="relative" style={{ height: DAY_HEIGHT }}>
        {Array.from({ length: 23 }, (_, index) => <span key={index} className="absolute right-2 -translate-y-1/2 text-[10px] tabular-nums text-subtle-foreground" style={{ top: (index + 1) * HOUR_HEIGHT }}>{formatHour(index + 1)}</span>)}
      </div>
      {days.map((date) => <div key={date} data-calendar-day={date} className={cn('relative border-l border-border', date === today && 'bg-[color-mix(in_srgb,var(--primary)_4%,transparent)]')} style={{ height: DAY_HEIGHT, backgroundImage: `repeating-linear-gradient(to bottom, transparent 0, transparent ${HOUR_HEIGHT - 1}px, var(--chart-grid) ${HOUR_HEIGHT - 1}px, var(--chart-grid) ${HOUR_HEIGHT}px)` }}>
        {layoutDayBlocks(blocks.filter((block) => block.date === date)).map(({ block, top, height }) => <CalendarBlock key={`${block.intervalId}:${block.date}`} block={block} top={top} height={height} />)}
        {date === today && <NowLine now={now} date={date} />}
      </div>)}
    </div>
  </div>
}
