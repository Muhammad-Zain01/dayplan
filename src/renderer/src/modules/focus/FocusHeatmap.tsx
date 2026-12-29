import { useState } from 'react'
import { weekdays, type activityReport } from '../../../../shared/activityReport'
import { HeatLegend, heatColor } from '@/components/charts/heat'
import { formatDuration, formatHour } from '@/lib/format'
import { cn } from '@/lib/utils'

const COLUMNS = 'grid grid-cols-[32px_repeat(24,minmax(0,1fr))_60px] gap-[3px]'
const COLOR = 'var(--chart-focus)'

export function FocusHeatmap({ hours }: { hours: ReturnType<typeof activityReport>['hours'] }) {
  const [active, setActive] = useState<{ day: number; hour: number } | null>(null)
  const peak = Math.max(1, ...hours.flat().map((cell) => cell.seconds))
  const seconds = active ? hours[active.day]?.[active.hour]?.seconds ?? 0 : 0
  return <div onPointerLeave={() => setActive(null)}>
    <div className="grid gap-[3px]" role="img" aria-label={`Focus by weekday and hour. ${hours.map((row, day) => `${weekdays[day]} ${formatDuration(row.reduce((sum, cell) => sum + cell.seconds, 0))}`).join(', ')}.`}>
      {hours.map((row, day) => <div key={weekdays[day]} className={cn(COLUMNS, 'items-center')}>
        <span className="text-[11px] text-muted-foreground">{weekdays[day]}</span>
        {row.map((cell) => <span
          key={cell.hour}
          className={cn('h-7 rounded-[4px]', active?.day === day && active.hour === cell.hour && 'outline outline-2 outline-foreground/60')}
          style={{ backgroundColor: heatColor(COLOR, cell.seconds / peak) }}
          onPointerEnter={() => setActive({ day, hour: cell.hour })}
        />)}
        <span className="text-right text-[11px] font-medium tabular-nums">{formatDuration(row.reduce((sum, cell) => sum + cell.seconds, 0))}</span>
      </div>)}
      <div className={COLUMNS} aria-hidden="true">
        {[0, 6, 12, 18].map((hour) => <span key={hour} className="text-[10px] text-subtle-foreground" style={{ gridColumn: `${hour + 2} / span 3`, gridRow: 1 }}>{formatHour(hour)}</span>)}
      </div>
    </div>
    <div className="mt-2 flex h-5 items-center justify-between gap-3">
      <span className="text-xs text-muted-foreground" data-heat-detail>{active && <>{weekdays[active.day]}, {formatHour(active.hour)}–{formatHour((active.hour + 1) % 24)}: <strong className="font-semibold text-foreground">{formatDuration(seconds)}</strong></>}</span>
      <HeatLegend color={COLOR} />
    </div>
  </div>
}
