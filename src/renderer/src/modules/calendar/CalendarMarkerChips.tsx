import { Flag } from 'lucide-react'
import type { GoalWithProgress, PeriodReview } from '../../../../shared/domain'
import { cn } from '@/lib/utils'

const PERIOD_NAMES = { week: 'Week', month: 'Month', year: 'Year' } as const

export function DeadlineChip({ goals, className }: { goals: readonly GoalWithProgress[] | undefined; className?: string }) {
  const [first] = goals ?? []
  if (!goals || !first) return null
  const allDone = goals.every((goal) => goal.status !== 'active')
  const names = goals.map((goal) => goal.title).join(', ')
  return <span title={`Goal deadline: ${names}`} aria-label={`Goal deadline: ${names}`} className={cn('inline-flex min-w-0 max-w-full items-center gap-1 rounded-[5px] px-1 text-[10px] font-medium leading-4', allDone ? 'bg-secondary text-muted-foreground' : 'bg-warning-soft text-warning', className)}>
    <Flag size={9} className="shrink-0" aria-hidden="true" /><span className="truncate">{goals.length === 1 ? first.title : `${goals.length} goals`}</span>
  </span>
}

export function ReviewScoreChips({ reviews }: { reviews: readonly PeriodReview[] | undefined }) {
  return <>{reviews?.map((review) => {
    const label = `${PERIOD_NAMES[review.periodType]} review: ${review.goalsCompleted} of ${review.goalsTotal} goals completed`
    return <span key={review.id} title={label} aria-label={label} className="inline-flex shrink-0 rounded-[5px] bg-primary-soft px-1 text-[10px] font-semibold leading-4 tabular-nums text-primary">{review.periodType === 'week' ? '' : `${PERIOD_NAMES[review.periodType][0]} `}{review.goalsCompleted}/{review.goalsTotal}</span>
  })}</>
}
