import { useCallback, useEffect, useRef, useState } from 'react'
import type { GoalWithProgress, ReadSource } from '../../../../shared/domain'
import type { PeriodType } from '../../../../shared/period'
import { errorMessage } from '@/lib/errors'
import { subscribeToSource } from '@/modules/sources/sourceChanges'

export interface PeriodGoalsState {
  goals: GoalWithProgress[] | null
  error: string | null
  reload: () => Promise<void>
}

/** Goals of one period, reloaded whenever local data changes. */
export function usePeriodGoals(periodType: PeriodType, periodStart: string, source: ReadSource): PeriodGoalsState {
  const [goals, setGoals] = useState<GoalWithProgress[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const requestId = useRef(0)

  const reload = useCallback(async (): Promise<void> => {
    const request = ++requestId.current
    try {
      const next = await window.dayplan.listPeriodGoals(periodType, periodStart, source)
      if (request !== requestId.current) return
      setGoals(next)
      setError(null)
    } catch (caught) {
      if (request === requestId.current) setError(errorMessage(caught, 'Goals could not be loaded.'))
    }
  }, [periodType, periodStart, source])

  useEffect(() => {
    setGoals(null)
    void reload()
    const unsubscribe = subscribeToSource(source, () => void reload())
    return () => { requestId.current += 1; unsubscribe() }
  }, [reload, source])

  return { goals, error, reload }
}
