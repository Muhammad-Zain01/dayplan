import { useEffect, useState } from 'react'
import type { GoalWithProgress, PeriodReview, ReadSource } from '../../../../shared/domain'
import { addLocalDays } from '../../../../shared/period'
import { errorMessage } from '@/lib/errors'
import { subscribeToSource } from '@/modules/sources/sourceChanges'

export interface CalendarMarkers {
  /** Goals due on each local day. */
  deadlines: ReadonlyMap<string, GoalWithProgress[]>
  /** Saved reviews, placed on the last day of their period. */
  reviews: ReadonlyMap<string, PeriodReview[]>
  error: string | null
}

const EMPTY: CalendarMarkers = { deadlines: new Map(), reviews: new Map(), error: null }

function groupBy<T>(items: readonly T[], dayOf: (item: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>()
  for (const item of items) groups.set(dayOf(item), [...groups.get(dayOf(item)) ?? [], item])
  return groups
}

export function useCalendarMarkers(from: string, to: string, source: ReadSource): CalendarMarkers {
  const [markers, setMarkers] = useState<CalendarMarkers>(EMPTY)
  useEffect(() => {
    let active = true
    const load = (): void => {
      void Promise.all([window.dayplan.listGoalDeadlines(from, to, source), window.dayplan.getReviewHistory({ from, to, limit: 60 }, source)])
        .then(([goals, history]) => {
          if (active) setMarkers({ deadlines: groupBy(goals, (goal) => goal.deadline), reviews: groupBy(history.reviews, (review) => addLocalDays(review.periodEnd, -1)), error: null })
        })
        .catch((caught: unknown) => { if (active) setMarkers({ ...EMPTY, error: errorMessage(caught, 'Goal deadlines could not be loaded.') }) })
    }
    setMarkers(EMPTY)
    load()
    const unsubscribe = subscribeToSource(source, load)
    return () => { active = false; unsubscribe() }
  }, [from, to, source])
  return markers
}
