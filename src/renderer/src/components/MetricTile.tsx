import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { useCountUp } from '@/hooks/useCountUp'
import { cn } from '@/lib/utils'
import { Card } from './ui/card'
import { Skeleton } from './ui/skeleton'

const tones = {
  neutral: 'bg-secondary text-muted-foreground',
  primary: 'bg-primary-soft text-primary',
  focus: 'bg-[color-mix(in_srgb,var(--chart-focus)_14%,transparent)] text-[var(--chart-focus)]',
  danger: 'bg-destructive-soft text-destructive',
  success: 'bg-success-soft text-success',
} as const

export function MetricTile({ label, value, format, icon: Icon, tone = 'neutral', loading = false, footer, onClick, className }: {
  label: string
  value: number | undefined
  format?: (value: number) => string
  icon: LucideIcon
  tone?: keyof typeof tones
  loading?: boolean
  footer?: ReactNode
  onClick?: () => void
  className?: string
}) {
  const animated = useCountUp(value ?? 0)
  const display = format ? format(Math.round(animated)) : String(Math.round(animated))
  const content = <>
    <div className="flex items-center justify-between gap-2">
      <span className="truncate text-xs font-medium text-muted-foreground">{label}</span>
      <span className={cn('flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-transform duration-300 group-hover:scale-110', tones[tone])}><Icon size={15} strokeWidth={2} /></span>
    </div>
    <div className="mt-3 text-[28px] font-semibold leading-none tracking-[-0.04em]">{loading && value === undefined ? <Skeleton className="h-7 w-14" /> : display}</div>
    {footer && <div className="mt-2.5 min-h-5">{footer}</div>}
  </>
  if (onClick) return <button type="button" onClick={onClick} className={cn('group lift rounded-2xl border border-border bg-card p-4 text-left shadow-card hover:border-border-strong focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring', className)}>{content}</button>
  return <Card className={cn('group p-4', className)}>{content}</Card>
}
