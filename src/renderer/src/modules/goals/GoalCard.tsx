import { useState } from 'react'
import { CalendarClock, Check, History, Lock, MoreHorizontal, Pencil, Plus, Repeat2, Trash2 } from 'lucide-react'
import type { GoalWithProgress } from '../../../../shared/domain'
import { localDateKey, periodEndExclusive } from '../../../../shared/period'
import { PriorityIndicator } from '@/components/PrioritySelect'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { formatRelativeDay } from '@/lib/format'
import { cn } from '@/lib/utils'
import { GoalProgressBar } from './GoalProgressBar'
import { PACE_LABELS, progressText, STATUS_LABELS } from './goalText'

export interface GoalActions {
  onAddProgress: (goal: GoalWithProgress) => void
  onShowProgress: (goal: GoalWithProgress) => void
  onEdit: (goal: GoalWithProgress) => void
  onDelete: (goal: GoalWithProgress) => void
}

const PACE_TONES = { ahead: 'bg-success-soft text-success', on_track: 'bg-secondary text-muted-foreground', behind: 'bg-warning-soft text-warning' } as const

export function GoalCard({ goal, readOnly, actions }: { goal: GoalWithProgress; readOnly: boolean; actions: GoalActions }) {
  const [menuOpen, setMenuOpen] = useState(false)
  const today = localDateKey(new Date())
  const isReviewed = goal.reviewedAt !== null
  const isActive = goal.status === 'active'
  const canEdit = !readOnly && !isReviewed
  const hasStarted = goal.periodStart <= today
  const showPace = isActive && hasStarted && today < periodEndExclusive(goal.periodType, goal.periodStart)

  function choose(action: (goal: GoalWithProgress) => void): void {
    setMenuOpen(false)
    action(goal)
  }
  const menuItem = 'flex h-8 w-full items-center gap-2 rounded-lg px-2 text-left text-[13px] transition-colors hover:bg-accent'

  return <Card className="flex flex-col p-4" data-goal={goal.title}>
    <div className="flex items-start gap-2">
      {goal.status === 'completed' && <span className="mt-0.5 flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full bg-success text-white"><Check size={12} strokeWidth={3} aria-hidden="true" /></span>}
      <h3 className={cn('min-w-0 flex-1 break-words text-sm font-semibold leading-5', !isActive && 'text-muted-foreground')}>{goal.title}</h3>
      <Popover open={menuOpen} onOpenChange={setMenuOpen}>
        <PopoverTrigger asChild><Button size="icon" variant="ghost" className="-mr-1.5 -mt-1 h-7 w-7" aria-label={`More actions for ${goal.title}`}><MoreHorizontal size={15} /></Button></PopoverTrigger>
        <PopoverContent align="end" className="w-44 p-1">
          <button type="button" className={menuItem} onClick={() => choose(actions.onShowProgress)}><History size={14} />View progress</button>
          {canEdit && <button type="button" className={menuItem} onClick={() => choose(actions.onEdit)}><Pencil size={14} />Edit</button>}
          {canEdit && <button type="button" className={cn(menuItem, 'text-destructive hover:bg-destructive-soft')} onClick={() => choose(actions.onDelete)}><Trash2 size={14} />Delete</button>}
        </PopoverContent>
      </Popover>
    </div>

    <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-muted-foreground">
      <PriorityIndicator priority={goal.priority} />
      <span className={cn('inline-flex items-center gap-1', goal.progress.isOverdue && 'font-medium text-destructive')}><CalendarClock size={12} aria-hidden="true" />{goal.progress.isOverdue ? 'Overdue · ' : 'Due '}{formatRelativeDay(goal.deadline)}</span>
      {goal.carriedFromGoalId && <span className="inline-flex items-center gap-1"><Repeat2 size={12} aria-hidden="true" />Carried over</span>}
      {goal.parentTitle && <span className="min-w-0 truncate">For “{goal.parentTitle}”</span>}
    </div>

    <div className="mt-auto pt-4">
      <div className="mb-1.5 flex items-baseline justify-between gap-2 text-xs">
        <span className="min-w-0 truncate font-medium tabular-nums">{progressText(goal)}</span>
        <span className="shrink-0 tabular-nums text-muted-foreground">{goal.progress.percent}%</span>
      </div>
      <GoalProgressBar goal={goal} />
      <div className="mt-3 flex min-h-8 items-center justify-between gap-2">
        <span className="flex flex-wrap items-center gap-1.5">
          {showPace && <Badge className={PACE_TONES[goal.progress.pace]}>{PACE_LABELS[goal.progress.pace]}</Badge>}
          {!isActive && <Badge className={goal.status === 'completed' ? 'bg-success-soft text-success' : ''}>{STATUS_LABELS[goal.status]}</Badge>}
          {isReviewed && <Badge><Lock size={10} aria-hidden="true" />Reviewed</Badge>}
        </span>
        {canEdit && hasStarted && <Button size="sm" variant={isActive ? 'soft' : 'ghost'} onClick={() => actions.onAddProgress(goal)}><Plus size={13} />Add progress</Button>}
      </div>
    </div>
  </Card>
}
