import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

export function Field({ label, hint, htmlFor, className, children }: { label: string; hint?: ReactNode; htmlFor?: string; className?: string; children: ReactNode }) {
  return <div className={cn('grid content-start gap-1.5', className)}>
    <label htmlFor={htmlFor} className="text-xs font-medium text-foreground">{label}</label>
    {children}
    {hint && <p className="text-[11px] leading-4 text-muted-foreground">{hint}</p>}
  </div>
}

export function Notice({ tone, children, className }: { tone: 'error' | 'success' | 'warning' | 'info'; children: ReactNode; className?: string }) {
  const tones = {
    error: 'border-destructive/20 bg-destructive-soft text-destructive',
    success: 'border-success/20 bg-success-soft text-success',
    warning: 'border-warning/20 bg-warning-soft text-warning',
    info: 'border-border bg-muted text-muted-foreground',
  }
  return <div role={tone === 'error' ? 'alert' : 'status'} className={cn('animate-rise flex items-start gap-2 rounded-[10px] border px-3 py-2 text-xs leading-5', tones[tone], className)}>{children}</div>
}
