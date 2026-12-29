import { useState } from 'react'
import { Check, ChevronDown, ListChecks, Plus } from 'lucide-react'
import type { GoalWithProgress } from '../../../../shared/domain'
import { periodLabel } from '../../../../shared/period'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { GoalMenu, type GoalActions } from './GoalMenu'
import { GoalProgressBar } from './GoalProgressBar'
import { progressText, updateLabel } from './goalText'
import { PrimaryMark } from './PrimaryMark'

const OPEN_UP_TO = 3

/** The goals that follow this one. They are counted, and never change its own progress. */
export function LinkedGoals({ main, actions }: { main: GoalWithProgress; actions: GoalActions }) {
  const [open, setOpen] = useState(main.linked.length <= OPEN_UP_TO)
  const done = main.linked.filter((goal) => goal.status === 'completed').length

  return <div className="mt-3 border-t border-border pt-2">
    <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex h-7 w-full items-center gap-1.5 rounded-md text-left text-xs font-medium text-muted-foreground hover:text-foreground">
      <ChevronDown size={13} aria-hidden="true" className={cn('transition-transform', !open && '-rotate-90')} />Linked goals · {done} of {main.linked.length} done
    </button>
    {open && <ul className="grid grid-cols-1 gap-2.5 pt-1.5">{main.linked.map((goal) => <LinkedRow key={goal.id} goal={goal} main={main} actions={actions} />)}</ul>}
  </div>
}

function LinkedRow({ goal, main, actions }: { goal: GoalWithProgress; main: GoalWithProgress; actions: GoalActions }) {
  const canLog = goal.reviewedAt === null
  const samePeriod = goal.periodType === main.periodType && goal.periodStart === main.periodStart

  return <li className="flex items-center gap-2" data-goal={goal.title}>
    <div className="min-w-0 flex-1">
      <div className="mb-1 flex items-baseline gap-2 text-xs">
        {goal.status === 'completed' && <Check size={12} strokeWidth={3} className="shrink-0 self-center text-success" aria-label="Completed" />}
        {goal.type === 'primary' && <PrimaryMark />}
        <span className="min-w-0 truncate font-medium">{goal.title}</span>
        <span className="ml-auto shrink-0 tabular-nums text-muted-foreground">{progressText(goal)}</span>
      </div>
      <GoalProgressBar goal={goal} className="h-1" />
      {!samePeriod && <p className="mt-1 truncate text-[11px] text-subtle-foreground">{periodLabel(goal.periodType, goal.periodStart)}</p>}
    </div>
    {canLog && <Button size="icon" variant="ghost" className="h-7 w-7 shrink-0" aria-label={`${updateLabel(goal.measure)} for ${goal.title}`} title={updateLabel(goal.measure)} onClick={() => actions.onAddProgress(goal)}>{goal.checklist ? <ListChecks size={14} /> : <Plus size={14} />}</Button>}
    <GoalMenu goal={goal} actions={actions} />
  </li>
}
