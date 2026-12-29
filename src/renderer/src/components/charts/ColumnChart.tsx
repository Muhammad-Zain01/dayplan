import { useState, type KeyboardEvent } from 'react'
import { cn } from '@/lib/utils'
import { useElementWidth } from './useElementWidth'
import { niceMaximum, topRoundedBar } from './scale'

export interface ColumnDatum {
  key: string
  axisLabel: string
  title: string
  value: number
}

interface ColumnChartProps {
  data: readonly ColumnDatum[]
  color: string
  label: string
  formatValue: (value: number) => string
  formatTick?: (value: number) => string
  maximum?: number
  average?: number
  onSelect?: (key:string)=>void
  currentKey?: string
  highlightKey?: string
  height?: number
  labelEvery?: number
  emptyMessage?: string
}

const axisWidth = 36
const axisBand = 24

export function ColumnChart({ onSelect,currentKey,data, color, label, formatValue, formatTick = formatValue, maximum, average, highlightKey, height = 220, labelEvery, emptyMessage = 'No data yet' }: ColumnChartProps) {
  const [containerRef, width] = useElementWidth<HTMLDivElement>()
  const [active, setActive] = useState<number | null>(null)
  const peak = Math.max(0, ...data.map((datum) => datum.value))
  const top = maximum ?? niceMaximum(peak)
  const left = axisWidth
  const plotTop = 10
  const plotBottom = height - axisBand
  const plotHeight = plotBottom - plotTop
  const plotWidth = Math.max(0, width - left)
  const slot = data.length ? plotWidth / data.length : 0
  const barWidth = Math.max(2, Math.min(28, slot * (data.length > 40 ? 0.7 : 0.62)))
  const averageY = average !== undefined && average > 0 ? plotBottom - (average / top) * plotHeight : null
  const ticks = [0, 0.5, 1].map((fraction) => fraction * top)
  const every = labelEvery ?? (data.length <= 14 ? 1 : data.length <= 31 ? 5 : 15)
  const activeDatum = active === null ? undefined : data[active]
  const empty = peak === 0

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
    if (!data.length) return
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      event.preventDefault()
      const step = event.key === 'ArrowRight' ? 1 : -1
      setActive((current) => Math.min(data.length - 1, Math.max(0, (current ?? (step > 0 ? -1 : data.length)) + step)))
    }
    if(event.key==='Enter' && activeDatum && onSelect)onSelect(activeDatum.key)
    if (event.key === 'Escape') setActive(null)
  }

  return <div
    ref={containerRef}
    className="relative w-full outline-none focus-visible:rounded-lg focus-visible:ring-[3px] focus-visible:ring-ring"
    style={{ height }}
    role={onSelect ? "group" : "img"}
    aria-label={onSelect ? label+" Use arrow keys and Enter to open history." : label}
    tabIndex={0}
    onKeyDown={onKeyDown}
    onBlur={() => setActive(null)}
    onPointerLeave={() => setActive(null)}
  >
    {width > 0 && <svg width={width} height={height} className={cn('block overflow-visible', active !== null && 'chart-dim')} aria-hidden="true">
      {ticks.map((tick) => {
        const y = plotBottom - (tick / top) * plotHeight
        return <g key={tick}>
          <line x1={left} x2={width} y1={y} y2={y} stroke="var(--chart-grid)" strokeWidth="1" />
          {(averageY === null || Math.abs(averageY - y) > 11) && <text x={left - 8} y={y + 3.5} textAnchor="end" className="tabular fill-subtle-foreground text-[10px]">{formatTick(tick)}</text>}
        </g>
      })}
      {data.map((datum, index) => {
        const x = left + index * slot + (slot - barWidth) / 2
        const barHeight = (datum.value / top) * plotHeight
        const isHighlight = datum.key === highlightKey
        return <g key={datum.key}>
          {currentKey === datum.key && <rect x={left+index*slot} width={slot} y={plotTop} height={plotHeight} fill="var(--primary)" opacity={0.12} rx={4}/>}
          {datum.value > 0
            ? <path
              d={topRoundedBar(x, plotBottom - barHeight, barWidth, barHeight)}
              fill={color}
              fillOpacity={highlightKey && !isHighlight ? 0.55 : 1}
              className="chart-bar"
              data-active={active === index}
              style={{ animationDelay: `${Math.min(index * (data.length > 31 ? 6 : 18), 360)}ms` }}
            />
            : <rect x={x} y={plotBottom - 2} width={barWidth} height={2} rx={1} fill="var(--chart-grid)" className="chart-bar" data-active={active === index} />}
          {(index % every === 0 || index === data.length - 1) && (data.length - 1 - index >= every * 0.8 || index === data.length - 1)
            && <text x={x + barWidth / 2} y={height - 6} textAnchor={index === data.length-1 && slot<42?'end':'middle'} className={cn('text-[10px]', isHighlight ? 'fill-foreground font-medium' : 'fill-subtle-foreground')}>{datum.axisLabel}</text>}
          <rect
            x={left + index * slot}
            y={plotTop}
            width={slot}
            height={plotHeight + axisBand}
            fill="transparent"
            className={onSelect ? 'cursor-pointer' : ''}
            onClick={()=>onSelect?.(datum.key)}
            onPointerEnter={() => setActive(index)}
            onPointerMove={() => setActive(index)}
          />
        </g>
      })}
      {averageY !== null && (() => {
        const y = averageY
        return <g pointerEvents="none">
          <line x1={left} x2={width} y1={y} y2={y} stroke="var(--foreground)" strokeOpacity="0.45" strokeWidth="1" />
          <text x={left - 8} y={y + 3.5} textAnchor="end" className="fill-foreground text-[10px] font-semibold">avg</text>
        </g>
      })()}
    </svg>}
    {empty && <div className="pointer-events-none absolute inset-x-0 top-[38%] text-center text-xs text-muted-foreground">{emptyMessage}</div>}
    {activeDatum && active !== null && width > 0 && <ChartTooltip
      x={left + active * slot + slot / 2}
      y={plotBottom - (activeDatum.value / top) * plotHeight}
      containerWidth={width}
      title={activeDatum.title}
      value={formatValue(activeDatum.value)}
      color={color}
    />}
  </div>
}

export function ChartTooltip({ x, y, containerWidth, title, value, color }: { x: number; y: number; containerWidth: number; title: string; value: string; color: string }) {
  const half = 70
  const clampedX = Math.min(containerWidth - half, Math.max(half, x))
  return <div
    role="status"
    className="pointer-events-none absolute z-20 w-max min-w-[96px] -translate-x-1/2 -translate-y-full rounded-lg border border-border bg-elevated px-2.5 py-1.5 shadow-raised transition-[left,top] duration-100 ease-out"
    style={{ left: clampedX, top: Math.max(0, y - 10) }}
  >
    <div className="text-[13px] font-semibold tabular-nums leading-5">{value}</div>
    <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground"><span className="h-[2px] w-2.5 rounded-full" style={{ backgroundColor: color }} />{title}</div>
  </div>
}
