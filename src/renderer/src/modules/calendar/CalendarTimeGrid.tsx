import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Sun, Moon, Sunrise, Sunset, Minus, Plus } from 'lucide-react'
import type { FocusCalendarBlock } from '../../../../shared/domain'
import { localDateKey } from '../../../../shared/period'
import { dayPart, dayParts } from '../../../../shared/activityReport'
import { Button } from '@/components/ui/button'
import { clockTime } from '../focus/ActivityHistory'
import { CalendarBlock } from './CalendarBlock'
import { HOUR_HEIGHT, layoutDayBlocks, minutesIntoDay } from './calendarLayout'

const bands = ['#f6c34910', 'transparent', '#ea883812', '#5682ce14']
const icons = [Sunrise, Sun, Sunset, Moon]
const levels = [0, 50, 75, 100, 125, 150, 200, 250, 300]

export function useMinuteClock(): Date {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000)
    return () => clearInterval(timer)
  }, [])
  return now
}

export function CalendarTimeGrid({
  days,
  blocks,
  corner,
  header,
}: {
  days: readonly string[]
  blocks: readonly FocusCalendarBlock[]
  corner?: ReactNode
  header: ReactNode
}) {
  const scroller = useRef<HTMLDivElement>(null)
  const heading = useRef<HTMLDivElement>(null)
  const now = useMinuteClock()
  const today = localDateKey(now)
  const firstDay = days[0]
  const single = days.length === 1
  const [zoom, setZoom] = useState(() => {
    const saved = Number(localStorage.getItem('calendarZoom') ?? 100)
    return single && levels.includes(saved) ? saved : 100
  })
  const [military, setMilitary] = useState(() => localStorage.getItem('calendar24') === 'true')
  const [available, setAvailable] = useState(400)
  const hour = zoom === 0 ? available / 24 : (HOUR_HEIGHT * zoom) / 100
  const previous = useRef(hour)
  const step = hour >= 132 ? 4 : hour >= 80 ? 2 : 1
  const time = clockTime(now.toISOString(), military)
  function change(next: number) {
    setZoom(next)
    localStorage.setItem('calendarZoom', String(next))
  }
  function adjust(delta: number) {
    change(levels[Math.max(1, Math.min(levels.length - 1, levels.indexOf(zoom) + delta))] ?? 100)
  }
  function jump() {
    scroller.current?.scrollTo({
      top: (now.getHours() + now.getMinutes() / 60) * hour - (scroller.current.clientHeight - (heading.current?.offsetHeight ?? 0)) / 2,
    })
  }
  useLayoutEffect(() => {
    const el = scroller.current,
      head = heading.current
    if (!el || !head) return
    const resize = () => setAvailable(Math.max(1, el.clientHeight - head.offsetHeight))
    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(el)
    observer.observe(head)
    return () => observer.disconnect()
  }, [])
  useLayoutEffect(() => {
    const el = scroller.current
    if (!el) return
    const center = (el.scrollTop + available / 2) / previous.current
    el.scrollTop = center * hour - available / 2
    previous.current = hour
  }, [hour, available])
  useEffect(() => {
    if (days.includes(today)) jump()
    else scroller.current?.scrollTo({ top: 7 * hour - 8 })
  }, [firstDay, days.length])
  useEffect(() => {
    if (!single) return
    const key = (e: KeyboardEvent) => {
      if (
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        document.querySelector('[role="dialog"]') ||
        (e.target instanceof HTMLElement && e.target.closest('input,textarea,select,[contenteditable]'))
      )
        return
      if (e.key === '+' || e.key === '=') adjust(1)
      else if (e.key === '-') adjust(-1)
      else if (e.key === '0') change(100)
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [single, zoom])

  const columns = { gridTemplateColumns: `96px repeat(${days.length},minmax(0,1fr))` }
  return (
    <>
      <div className="mb-2 flex flex-wrap items-center justify-end gap-1">
        <div className="mr-auto flex flex-wrap gap-3 text-[11px] text-muted-foreground">
          {icons.map((Icon, i) => (
            <span key={i} className="flex items-center gap-1">
              <Icon size={13} />
              {dayParts[i]}
            </span>
          ))}
        </div>
        {days.includes(today) && (
          <Button size="sm" variant="ghost" onClick={jump}>
            Jump to now
          </Button>
        )}
        <Button
          size="sm"
          variant="ghost"
          aria-pressed={military}
          onClick={() => {
            localStorage.setItem('calendar24', String(!military))
            setMilitary(!military)
          }}
        >
          {military ? '24 h' : 'AM/PM'}
        </Button>
        {single && (
          <div className="flex items-center rounded-xl border border-border bg-card p-0.5">
            <Button size="icon" variant="ghost" title="Zoom out (−)" aria-label="Zoom out" disabled={zoom <= 50} onClick={() => adjust(-1)}>
              <Minus size={14} />
            </Button>
            <Button size="sm" variant="ghost" className="w-16" title="Reset zoom (0)" onClick={() => change(100)}>
              {zoom ? zoom + '%' : 'Fit'}
            </Button>
            <Button size="icon" variant="ghost" aria-label="Zoom in" title="Zoom in (+)" disabled={zoom >= 300} onClick={() => adjust(1)}>
              <Plus size={14} />
            </Button>
            <Button size="sm" variant={zoom ? 'ghost' : 'soft'} onClick={() => change(0)}>
              Fit day
            </Button>
          </div>
        )}
      </div>
      <div
        ref={scroller}
        tabIndex={0}
        role="region"
        aria-label="Hours of the day"
        className="h-[max(360px,calc(100vh-370px))] overflow-y-auto overflow-x-hidden rounded-2xl border border-border bg-card shadow-card [scrollbar-width:thin]"
      >
        <div ref={heading} className="sticky top-0 z-40 grid border-b border-border bg-card" style={columns}>
          <div className="flex items-center justify-center">{corner}</div>
          {header}
        </div>
        <div className="relative grid" style={{ ...columns, height: hour * 24 }}>
          {Array.from({ length: 24 }, (_, h) => {
            const part = dayPart(h)
            const Icon = icons[part] ?? Sun
            return (
              <div
                key={h}
                className="pointer-events-none absolute inset-x-0 border-b border-[var(--chart-grid)]"
                style={{ height: hour, top: h * hour, background: bands[part] }}
              >
                {Array.from({ length: step }, (_, tick) => (
                  <div
                    key={tick}
                    style={{ top: (tick * hour) / step }}
                    className={
                      'absolute inset-x-0 flex h-4 items-center gap-1 pl-2 text-[10px] tabular-nums text-muted-foreground ' +
                      (tick ? 'border-t border-dashed border-border/60 opacity-75' : '')
                    }
                  >
                    {tick === 0 ? <Icon aria-label={dayParts[part]} size={12} /> : <span className="w-3" />}
                    {(hour >= 17 || h % 2 === 0) && clockTime(new Date(2024, 0, 1, h, (tick * 60) / step).toISOString(), military)}
                  </div>
                ))}
              </div>
            )
          })}
          <div />
          {days.map((date) => (
            <div key={date} data-calendar-day={date} className={'relative border-l border-border ' + (date === today ? 'bg-primary/[0.035]' : '')}>
              {layoutDayBlocks(
                blocks.filter((b) => b.date === date),
                hour,
              ).map(({ block, top, height }) => (
                <CalendarBlock
                  key={block.intervalId + block.date}
                  block={block}
                  top={top}
                  height={Math.max(2, height - 1)}
                  military={military}
                  single={single}
                />
              ))}
              {date === today && (
                <div
                  aria-hidden
                  className="pointer-events-none absolute inset-x-0 z-30 flex items-center border-t border-destructive"
                  style={{ top: (minutesIntoDay(date, now.toISOString()) * hour) / 60 }}
                >
                  <span className="absolute right-0 rounded bg-destructive px-1.5 py-px text-[10px] text-white">{time}</span>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </>
  )
}
