import { useState } from 'react'
import { cn } from '@/lib/utils'

export interface BreakdownItem {
  key: string
  label: string
  value: number
  color: string
}

export function StackedBreakdown({ items, label, unit }: { items: readonly BreakdownItem[]; label: string; unit: string }) {
  const [active, setActive] = useState<string | null>(null)
  const total = items.reduce((sum, item) => sum + item.value, 0)
  const visible = items.filter((item) => item.value > 0)
  return <div>
    <div className="flex h-3 w-full gap-[2px] overflow-hidden rounded-full bg-[var(--chart-track)]" role="img" aria-label={`${label}: ${items.map((item) => `${item.label} ${item.value}`).join(', ')}`}>
      {visible.map((item) => <span
        key={item.key}
        className={cn('chart-bar-x h-full transition-opacity duration-150 first:rounded-l-full last:rounded-r-full', active && active !== item.key && 'opacity-35')}
        style={{ width: `${item.value / total * 100}%`, backgroundColor: item.color }}
        onPointerEnter={() => setActive(item.key)}
        onPointerLeave={() => setActive(null)}
      />)}
    </div>
    <ul className="mt-4 grid gap-1">
      {items.map((item) => <li
        key={item.key}
        onPointerEnter={() => setActive(item.key)}
        onPointerLeave={() => setActive(null)}
        className={cn('flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-xs transition-colors', active === item.key ? 'bg-accent' : '')}
      >
        <span className="h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ backgroundColor: item.color }} />
        <span className="flex-1 truncate text-foreground">{item.label}</span>
        <span className="tabular font-semibold">{item.value}</span>
        <span className="tabular w-10 text-right text-muted-foreground">{total ? Math.round(item.value / total * 100) : 0}%</span>
      </li>)}
    </ul>
    {total === 0 && <p className="mt-2 text-center text-xs text-muted-foreground">No {unit}</p>}
  </div>
}

export function RankedBars({ items, color, label }: { items: ReadonlyArray<Omit<BreakdownItem, 'color'>>; color: string; label: string }) {
  const peak = Math.max(1, ...items.map((item) => item.value))
  return <ul className="grid gap-2.5" aria-label={label}>
    {items.map((item, index) => <li key={item.key} className="group grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 text-xs" title={`${item.label}: ${item.value}`}>
      <span className="truncate text-foreground">{item.label}</span>
      <span className="tabular row-span-2 self-end pb-px font-semibold">{item.value}</span>
      <span className="h-2 overflow-hidden rounded-full bg-[var(--chart-track)]">
        <span className="chart-bar-x block h-full rounded-full transition-[filter] group-hover:brightness-110" style={{ width: `${item.value / peak * 100}%`, backgroundColor: color, animationDelay: `${index * 50}ms` }} />
      </span>
    </li>)}
  </ul>
}
