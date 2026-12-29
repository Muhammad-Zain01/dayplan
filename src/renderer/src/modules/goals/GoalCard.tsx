import { CalendarClock, Check, Lock, Plus, Repeat2 } from 'lucide-react'
import type { GoalWithProgress } from '../../../../shared/domain'
import { localDateKey, periodEndExclusive, periodLastDay } from '../../../../shared/period'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { formatRelativeDay } from '@/lib/format'
import { cn } from '@/lib/utils'
import { ChecklistItems } from './ChecklistItems'
import { GoalMenu, type GoalActions } from './GoalMenu'
import { GoalProgressBar } from './GoalProgressBar'
import { nextStageText, PACE_LABELS, progressText, STATUS_LABELS, TYPE_LABELS, updateLabel } from './goalText'
import { LinkedGoals } from './LinkedGoals'

const PACE_TONES = { ahead: 'bg-success-soft text-success', on_track: 'bg-secondary text-muted-foreground', behind: 'bg-warning-soft text-warning' } as const

export function GoalCard({ goal, actions }: { goal: GoalWithProgress; actions: GoalActions }) {
  const today = localDateKey(new Date())
  const isReviewed = goal.reviewedAt !== null
  const isActive = goal.status === 'active'
  const isPrimary = goal.type === 'primary'
  const hasStarted = goal.periodStart <= today
  const pace = isActive && hasStarted && today < periodEndExclusive(goal.periodType, goal.periodStart) ? goal.progress.pace : null
  // Most goals are due when their period ends, so only a different or missed date is worth a line.
  const showDue = goal.progress.isOverdue || goal.deadline !== periodLastDay(goal.periodType, goal.periodStart)
  const nextStage = isActive && goal.measure === 'stages' ? nextStageText(goal) : null
  const hasDetails = isPrimary || showDue || nextStage !== null || goal.carriedFromGoalId !== null || goal.parentTitle !== null

  return <Card className={cn('flex flex-col p-4', isPrimary && 'border-primary/30 md:col-span-2 xl:col-span-3')} data-goal={goal.title}>
    <div className="flex items-start gap-2">
      {goal.status === 'completed' && <span className="mt-0.5 flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full bg-success text-white"><Check size={12} strokeWidth={3} aria-hidden="true" /></span>}
      <h3 className={cn('min-w-0 flex-1 break-words text-sm font-semibold leading-5', !isActive && 'text-muted-foreground')}>{goal.title}</h3>
      <GoalMenu goal={goal} actions={actions} className="-mr-1.5 -mt-1" />
    </div>

    {hasDetails && <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-muted-foreground">
      {isPrimary && <Badge className="bg-primary-soft text-primary">{TYPE_LABELS.primary}</Badge>}
      {goal.parentTitle && <span className="min-w-0 truncate">{goal.type === 'supporting' ? 'Supports' : 'Follows'} “{goal.parentTitle}”</span>}
      {showDue && <span className={cn('inline-flex items-center gap-1', goal.progress.isOverdue && 'font-medium text-destructive')}><CalendarClock size={12} aria-hidden="true" />{goal.progress.isOverdue ? 'Overdue · ' : 'Due '}{formatRelativeDay(goal.deadline)}</span>}
      {nextStage && <span>Next: {nextStage}</span>}
      {goal.carriedFromGoalId && <span className="inline-flex items-center gap-1"><Repeat2 size={12} aria-hidden="true" />Carried over</span>}
    </div>}

    <div className="mt-auto pt-4">
      <div className="mb-1.5 flex items-baseline justify-between gap-2 text-xs">
        <span className="min-w-0 truncate font-medium tabular-nums">{progressText(goal)}</span>
        {(goal.measure === 'number' || goal.measure === 'checklist') && <span className="shrink-0 tabular-nums text-muted-foreground">{goal.progress.percent}%</span>}
      </div>
      <GoalProgressBar goal={goal} />
      {(goal.checklist === null || pace || !isActive || isReviewed) && <div className="mt-3 flex min-h-8 items-center justify-between gap-2">
        <span className="flex flex-wrap items-center gap-1.5">
          {pace && <Badge className={PACE_TONES[pace]}>{PACE_LABELS[pace]}</Badge>}
          {!isActive && <Badge className={goal.status === 'completed' ? 'bg-success-soft text-success' : ''}>{STATUS_LABELS[goal.status]}</Badge>}
          {isReviewed && <Badge><Lock size={10} aria-hidden="true" />Reviewed</Badge>}
        </span>
        {!isReviewed && !goal.checklist && <Button size="sm" variant={isActive ? 'soft' : 'ghost'} onClick={() => actions.onAddProgress(goal)}><Plus size={13} />{updateLabel(goal.measure)}</Button>}
      </div>}
    </div>

    {goal.checklist && <div className="mt-2 border-t border-border pt-2"><ChecklistItems goal={goal} collapsible /></div>}

    {goal.linked.length > 0 && <LinkedGoals main={goal} actions={actions} />}
  </Card>
}
