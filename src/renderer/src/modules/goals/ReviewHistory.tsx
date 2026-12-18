import { useEffect, useState } from 'react'
import { ClipboardCheck } from 'lucide-react'
import type { ReadSource, ReviewHistory as ReviewHistoryData } from '../../../../shared/domain'
import { periodLabel, type PeriodType } from '../../../../shared/period'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Notice } from '@/components/ui/field'
import { Segmented } from '@/components/ui/segmented'
import { Skeleton } from '@/components/ui/skeleton'
import { errorMessage } from '@/lib/errors'
import { subscribeToSource } from '@/modules/sources/sourceChanges'
import { useReviews } from '@/modules/reviews/ReviewProvider'

const OPTIONS = [{ value: 'week' as const, label: 'Weeks' }, { value: 'month' as const, label: 'Months' }, { value: 'year' as const, label: 'Years' }]
const HISTORY_LIMIT = 26

export function ReviewHistory({ source }: { source: ReadSource }) {
  const { startReviews } = useReviews()
  const [periodType, setPeriodType] = useState<PeriodType>('week')
  const [history, setHistory] = useState<ReviewHistoryData | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    const load = (): void => {
      void window.dayplan.getReviewHistory({ periodType, limit: HISTORY_LIMIT }, source)
        .then((next) => { if (active) { setHistory(next); setError(null) } })
        .catch((caught: unknown) => { if (active) setError(errorMessage(caught, 'Past reviews could not be loaded.')) })
    }
    setHistory(null)
    load()
    const unsubscribe = subscribeToSource(source, load)
    return () => { active = false; unsubscribe() }
  }, [periodType, source])

  return <section aria-label="Review history">
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-[15px] font-semibold tracking-[-0.015em]">History</h2>
      <Segmented size="sm" label="History period" value={periodType} onChange={setPeriodType} options={OPTIONS} />
    </div>
    {error ? <Notice tone="error">{error}</Notice>
      : history === null ? <Skeleton className="h-20 w-full rounded-2xl" />
        : history.pending.length + history.reviews.length === 0 ? <Card className="px-5 py-6 text-center text-xs text-muted-foreground">Finished reviews will appear here.</Card>
          : <Card className="divide-y divide-border">
            {history.pending.map((review) => <div key={review.periodStart} className="flex min-h-12 items-center gap-3 px-4 py-2 text-[13px]">
              <span className="min-w-0 flex-1 truncate font-medium">{periodLabel(review.periodType, review.periodStart)}</span>
              <span className="text-xs text-warning">Not reviewed</span>
              <Button size="sm" variant="outline" aria-label={`Review ${periodLabel(review.periodType, review.periodStart)}`} onClick={() => startReviews([review])}><ClipboardCheck size={13} />Review</Button>
            </div>)}
            {history.reviews.map((review) => <div key={review.id} className="flex min-h-12 items-center gap-3 px-4 py-2 text-[13px]">
              <span className="min-w-0 flex-1 truncate font-medium">{periodLabel(review.periodType, review.periodStart)}</span>
              <span className="tabular-nums text-muted-foreground"><strong className="font-semibold text-foreground">{review.goalsCompleted}/{review.goalsTotal}</strong> goals completed</span>
            </div>)}
          </Card>}
  </section>
}
