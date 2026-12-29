import type { ReactNode } from 'react'
import { Card } from '@/components/ui/card'

export function ChartCard({
  title,
  origin,
  action,
  swatch,
  headline,
  stats,
  note,
  children,
}: {
  title: string
  origin?: string | undefined
  action?: ReactNode
  swatch?: string
  headline?: ReactNode
  stats?: ReactNode
  note?: string
  children: ReactNode
}) {
  return (
    <Card className="min-w-0 p-5">
      <div className="flex min-h-5 items-center gap-2 text-xs font-medium text-muted-foreground">
        {swatch && <span className="h-2.5 w-2.5 rounded-[3px]" style={{ backgroundColor: swatch }} />}
        <h2>{title}</h2>
        {origin && <span className="ml-auto rounded-md bg-secondary px-1.5 text-[10px] leading-5">{origin}</span>}
        {action && <div className="ml-auto">{action}</div>}
      </div>
      {headline && <div className="mt-1.5 truncate text-lg font-semibold tracking-[-0.02em]">{headline}</div>}
      {stats && <div className="mt-3 grid grid-cols-3 gap-4 border-b border-border pb-4">{stats}</div>}
      <div className="mt-4">{children}</div>
      {note && <p className="mt-2 text-[11px] text-subtle-foreground">{note}</p>}
    </Card>
  )
}
