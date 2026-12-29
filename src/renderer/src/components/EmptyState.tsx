import type { LucideIcon } from 'lucide-react'
import { Plus } from 'lucide-react'
import { Button } from './ui/button'

export function EmptyState({ icon: Icon, title, description, actionLabel = 'Add task', onAction }: { icon: LucideIcon; title: string; description?: string; actionLabel?: string; onAction?: (() => void) | undefined }) {
  return <div className="animate-rise flex flex-col items-center px-4 py-14 text-center">
    <div className="relative mb-4">
      <div className="absolute inset-0 -m-3 rounded-full bg-primary-soft opacity-60 blur-md" />
      <div className="relative flex h-12 w-12 items-center justify-center rounded-2xl border border-border bg-card text-primary shadow-card"><Icon size={20} /></div>
    </div>
    <div className="text-sm font-semibold">{title}</div>
    {description && <p className="mt-1 max-w-xs text-xs leading-5 text-muted-foreground">{description}</p>}
    {onAction && <Button className="mt-4" size="sm" variant="outline" onClick={onAction}><Plus size={14} />{actionLabel}</Button>}
  </div>
}
