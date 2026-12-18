import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { Card } from './ui/card'

export function SettingsSection({ id, title, description, badge, action, children }: { id: string; title: string; description?: string; badge?: ReactNode; action?: ReactNode; children: ReactNode }) {
  return <Card id={id} className="overflow-hidden">
    <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-3.5">
      <div className="min-w-0">
        <h2 className="flex items-center gap-2 text-[13px] font-semibold">{title}{badge}</h2>
        {description && <p className="mt-0.5 truncate text-xs text-muted-foreground">{description}</p>}
      </div>
      {action}
    </div>
    <div className="divide-y divide-border">{children}</div>
  </Card>
}

export function SettingsRow({ label, description, stacked = false, children }: { label: string; description?: ReactNode; stacked?: boolean; children: ReactNode }) {
  return <div className={cn('px-5 py-3.5', stacked ? 'grid gap-2' : 'flex flex-wrap items-center justify-between gap-x-6 gap-y-2')}>
    <div className={cn('min-w-0', !stacked && 'max-w-sm')}>
      <div className="text-[13px] font-medium">{label}</div>
      {description && <p className="mt-0.5 text-xs leading-5 text-muted-foreground">{description}</p>}
    </div>
    {children}
  </div>
}

export function StatusPill({ on, onLabel, offLabel }: { on: boolean; onLabel: string; offLabel: string }) {
  return <span className={cn('inline-flex h-5 items-center gap-1.5 rounded-full px-2 text-[11px] font-medium', on ? 'bg-success-soft text-success' : 'bg-secondary text-muted-foreground')}>
    <span className={cn('h-1.5 w-1.5 rounded-full', on ? 'live-dot bg-success text-success' : 'bg-subtle-foreground')} />{on ? onLabel : offLabel}
  </span>
}
