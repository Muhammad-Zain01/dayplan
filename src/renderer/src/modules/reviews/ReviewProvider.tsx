import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { DueReview } from '../../../../shared/domain'
import { PeriodReviewDialog } from './PeriodReviewDialog'

export type ReviewablePeriod = Pick<DueReview, 'periodType' | 'periodStart'>

interface ReviewState {
  dueReviews: DueReview[]
  /** Opens the checklist and steps through these periods in order. */
  startReviews: (periods: readonly ReviewablePeriod[]) => void
}

const ReviewContext = createContext<ReviewState | null>(null)

export function ReviewProvider({ workspaceId, children }: { workspaceId: string | null; children: ReactNode }) {
  const [dueReviews, setDueReviews] = useState<DueReview[]>([])
  const [queue, setQueue] = useState<readonly ReviewablePeriod[]>([])

  useEffect(() => {
    if (!workspaceId) return
    let active = true
    setQueue([])
    const unsubscribe = window.dayplan.onReviewsDueChanged((reviews) => { if (active) setDueReviews(reviews) })
    // The alert is a reminder; if it can't load, the Goals page still lists the same reviews.
    void window.dayplan.listDueReviews().then((reviews) => { if (active) setDueReviews(reviews) }).catch(() => undefined)
    return () => { active = false; unsubscribe() }
  }, [workspaceId])

  const startReviews = useCallback((periods: readonly ReviewablePeriod[]) => setQueue(periods), [])
  const value = useMemo(() => ({ dueReviews, startReviews }), [dueReviews, startReviews])
  return <ReviewContext.Provider value={value}>
    {children}
    <PeriodReviewDialog queue={queue} onClose={() => setQueue([])} />
  </ReviewContext.Provider>
}

export function useReviews(): ReviewState {
  const state = useContext(ReviewContext)
  if (!state) throw new Error('useReviews must be used inside ReviewProvider.')
  return state
}
