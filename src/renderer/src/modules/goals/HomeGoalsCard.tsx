import { ArrowRight, Check, Target } from 'lucide-react'
import { periodStartFor } from '../../../../shared/period'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { GoalProgressBar } from './GoalProgressBar'
import { progressText } from './goalText'
import { PrimaryMark } from './PrimaryMark'
import { topLevelGoals } from './topLevelGoals'
import { usePeriodGoals } from './usePeriodGoals'

const VISIBLE_GOALS = 3

export function HomeGoalsCard({ periodType, onOpen }: { periodType: 'week' | 'month'; onOpen: () => void }) {
  const { goals, error } = usePeriodGoals(periodType, periodStartFor(periodType, new Date()))
  const title = periodType === 'week' ? 'Goals this week' : 'Goals this month'
  return <Card className="min-w-0">
    <CardHeader>
      <CardTitle className="flex items-center gap-2"><Target size={15} className="text-muted-foreground" />{title}</CardTitle>
      <Button size="sm" variant="ghost" className="group -mr-2" onClick={onOpen}>{goals?.length ? 'All goals' : 'Set a goal'}<ArrowRight size={13} className="transition-transform group-hover:translate-x-0.5" /></Button>
    </CardHeader>
    <CardContent>
      {error ? <p role="alert" className="text-xs text-destructive">{error}</p>
        : goals === null ? <Skeleton className="h-16 w-full rounded-lg" />
          : goals.length === 0 ? <p className="text-xs leading-5 text-muted-foreground">No goals yet. For example: “{periodType === 'week' ? 'Focus 20 hours this week' : 'Read 300 pages this month'}”.</p>
            : <ul className="grid gap-3.5">{topLevelGoals(goals).slice(0, VISIBLE_GOALS).map((goal) => <li key={goal.id}>
              <div className="mb-1.5 flex items-center gap-2 text-xs">
                {goal.status === 'completed' ? <Check size={13} strokeWidth={3} className="shrink-0 text-success" aria-label="Completed" /> : goal.type === 'primary' && <PrimaryMark />}
                <span className="min-w-0 flex-1 truncate font-medium">{goal.title}</span>
                <span className="shrink-0 tabular-nums text-muted-foreground">{progressText(goal)}</span>
              </div>
              <GoalProgressBar goal={goal} />
            </li>)}</ul>}
    </CardContent>
  </Card>
}
