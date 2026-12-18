import type { GoalWithProgress } from '../../../../shared/domain'
import { cn } from '@/lib/utils'
import { progressText } from './goalText'

export function GoalProgressBar({ goal, className }: { goal: GoalWithProgress; className?: string }) {
  const color = goal.status === 'completed' ? 'bg-success' : goal.progress.isOverdue ? 'bg-destructive' : 'bg-primary'
  return <div
    role="progressbar"
    aria-label={`${goal.title}: ${progressText(goal)}`}
    aria-valuemin={0}
    aria-valuemax={100}
    aria-valuenow={Math.min(100, goal.progress.percent)}
    aria-valuetext={`${progressText(goal)}, ${goal.progress.percent}%`}
    className={cn('h-1.5 overflow-hidden rounded-full bg-[var(--chart-track)]', className)}
  >
    <div className={cn('h-full rounded-full transition-[width] duration-700 ease-[var(--ease-out-soft)]', color)} style={{ width: `${Math.min(100, goal.progress.percent)}%` }} />
  </div>
}
