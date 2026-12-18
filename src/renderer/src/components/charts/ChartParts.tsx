import type { ReactNode } from 'react'
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react'
import { cn } from '@/lib/utils'

export function Delta({ value, suffix = '%', label }: { value: number | null; suffix?: string; label?: string }) {
  if (value === null) return null
  const tone = value > 0 ? 'bg-success-soft text-success' : value < 0 ? 'bg-destructive-soft text-destructive' : 'bg-secondary text-muted-foreground'
  const Icon = value > 0 ? ArrowUpRight : value < 0 ? ArrowDownRight : Minus
  return <span className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground">
    <span className={cn('inline-flex h-5 items-center gap-0.5 rounded-md px-1.5 font-semibold tabular-nums', tone)}><Icon size={12} strokeWidth={2.5} />{value > 0 ? '+' : ''}{value}{suffix}</span>
    {label}
  </span>
}

export function StatFigure({ label, value, detail, className }: { label: string; value: ReactNode; detail?: ReactNode; className?: string }) {
  return <div className={cn('min-w-0', className)}>
    <div className="truncate text-[11px] font-medium text-muted-foreground">{label}</div>
    <div className="mt-1 truncate text-xl font-semibold tracking-[-0.02em]">{value}</div>
    {detail && <div className="mt-1">{detail}</div>}
  </div>
}

export function DataTable({ rows, summary = 'Show data' }: { rows: ReadonlyArray<{ key: string; label: string; value: string }>; summary?: string }) {
  if (!rows.length) return null
  return <details className="group mt-3 text-xs">
    <summary className="inline-flex cursor-pointer list-none items-center gap-1 rounded-md px-1 py-0.5 text-[11px] font-medium text-subtle-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
      <span className="inline-block transition-transform group-open:rotate-90">›</span>{summary}
    </summary>
    <ul className="animate-rise mt-2 grid max-h-44 grid-cols-2 gap-x-6 gap-y-1 overflow-y-auto rounded-lg bg-muted/60 p-3 sm:grid-cols-3">
      {rows.map((row) => <li key={row.key} className="flex justify-between gap-3 text-muted-foreground"><span className="truncate">{row.label}</span><span className="font-medium tabular-nums text-foreground">{row.value}</span></li>)}
    </ul>
  </details>
}

export function ProgressRing({ value, size = 44, stroke = 4, color = 'var(--primary)', children, label }: { value: number; size?: number; stroke?: number; color?: string; children?: ReactNode; label?: string }) {
  const radius = (size - stroke) / 2
  const circumference = 2 * Math.PI * radius
  const clamped = Math.max(0, Math.min(1, value))
  return <div className="relative inline-flex shrink-0 items-center justify-center" style={{ width: size, height: size }} role={label ? 'img' : undefined} aria-label={label}>
    <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
      <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="var(--chart-track)" strokeWidth={stroke} />
      <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={circumference} strokeDashoffset={circumference * (1 - clamped)} className="transition-[stroke-dashoffset] duration-700 ease-[var(--ease-out-soft)]" />
    </svg>
    {children && <div className="absolute inset-0 flex items-center justify-center">{children}</div>}
  </div>
}
