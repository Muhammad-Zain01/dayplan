import { useCallback, useEffect, useRef, useState } from 'react'
import type { GoalWithProgress } from '../../../../shared/domain'
import type { PeriodType } from '../../../../shared/period'
import { errorMessage } from '@/lib/errors'

export interface PeriodGoalsState {
  goals: GoalWithProgress[] | null
  error: string | null
  reload: () => Promise<void>
}

/** Goals of one period, reloaded whenever local data changes. */
export function usePeriodGoals(periodType: PeriodType, periodStart: string): PeriodGoalsState {
  const [goals, setGoals] = useState<GoalWithProgress[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const requestId = useRef(0)

  const reload = useCallback(async (): Promise<void> => {
    const request = ++requestId.current
    try {
      const next = await window.dayplan.listPeriodGoals(periodType, periodStart)
      if (request !== requestId.current) return
      setGoals(next)
      setError(null)
    } catch (caught) {
      if (request === requestId.current) setError(errorMessage(caught, 'Goals could not be loaded.'))
    }
  }, [periodType, periodStart])

  useEffect(() => {
    setGoals(null)
    void reload()
    const unsubscribe = window.dayplan.onDataChanged(() => void reload())
    return () => { requestId.current += 1; unsubscribe() }
  }, [reload])

  return { goals, error, reload }
}
