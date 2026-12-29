import { useState } from 'react'
import { History, MoreHorizontal, Pencil, Trash2 } from 'lucide-react'
import type { GoalWithProgress } from '../../../../shared/domain'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'

export interface GoalActions {
  onAddProgress: (goal: GoalWithProgress) => void
  onShowProgress: (goal: GoalWithProgress) => void
  onEdit: (goal: GoalWithProgress) => void
  onDelete: (goal: GoalWithProgress) => void
}

export function GoalMenu({ goal, actions, className }: { goal: GoalWithProgress; actions: GoalActions; className?: string }) {
  const [open, setOpen] = useState(false)
  const canEdit = goal.reviewedAt === null

  function choose(action: (goal: GoalWithProgress) => void): void {
    setOpen(false)
    action(goal)
  }
  const menuItem = 'flex h-8 w-full items-center gap-2 rounded-lg px-2 text-left text-[13px] transition-colors hover:bg-accent'

  return <Popover open={open} onOpenChange={setOpen}>
    <PopoverTrigger asChild><Button size="icon" variant="ghost" className={cn('h-7 w-7 shrink-0', className)} aria-label={`More actions for ${goal.title}`}><MoreHorizontal size={15} /></Button></PopoverTrigger>
    <PopoverContent align="end" className="w-44 p-1">
      <button type="button" className={menuItem} onClick={() => choose(actions.onShowProgress)}><History size={14} />View progress</button>
      {canEdit && <button type="button" className={menuItem} onClick={() => choose(actions.onEdit)}><Pencil size={14} />Edit</button>}
      {canEdit && <button type="button" className={cn(menuItem, 'text-destructive hover:bg-destructive-soft')} onClick={() => choose(actions.onDelete)}><Trash2 size={14} />Delete</button>}
    </PopoverContent>
  </Popover>
}
