import { useCallback, useEffect, useRef, useState } from 'react'
import type { FocusCalendarRange, ReadSource } from '../../../../shared/domain'
import { startOfLocalDay } from '../../../../shared/period'
import { errorMessage } from '@/lib/errors'
import { subscribeToSource } from '@/modules/sources/sourceChanges'

const LIVE_REFRESH_MS = 10_000

export interface FocusCalendarState {
  range: FocusCalendarRange | null
  loading: boolean
  error: string | null
  reload: () => void
}

/** Loads the visible range and keeps a running local block growing. */
export function useFocusCalendar(from: string, to: string, source: ReadSource, report = false): FocusCalendarState {
  const [range, setRange] = useState<FocusCalendarRange | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const requestId = useRef(0)

  const load = useCallback(async (): Promise<void> => {
    const request = ++requestId.current
    try {
      const read = report ? window.dayplan.getActivityRange : window.dayplan.getFocusCalendar
      const next = await read(startOfLocalDay(from).toISOString(), startOfLocalDay(to).toISOString(), source)
      if (request !== requestId.current) return
      setRange(next)
      setError(null)
    } catch (caught) {
      if (request === requestId.current) setError(errorMessage(caught, 'The calendar could not be loaded.'))
    } finally {
      if (request === requestId.current) setLoading(false)
    }
  }, [from, to, source, report])

  useEffect(() => {
    setRange(null)
    setError(null)
    setLoading(true)
    void load()
    return () => { requestId.current += 1 }
  }, [load])

  useEffect(() => {
    if (source !== 'local') return subscribeToSource(source, () => void load())
    const refresh = () => void load()
    const unsubscribeChanges=subscribeToSource('local',refresh)
    let lastState: string | null = null
    let lastLoad = Date.now()
    const unsubscribe = window.dayplan.onFocusTimerState((snapshot) => {
      const state = `${snapshot.sessionId}:${snapshot.status}`
      const stateChanged = state !== lastState
      lastState = state
      if (!stateChanged && (snapshot.status !== 'running' || Date.now() - lastLoad < (report ? 60000 : LIVE_REFRESH_MS))) return
      lastLoad = Date.now()
      void load()
    })
    return () => { unsubscribe(); unsubscribeChanges() }
  }, [load, source])

  const reload = useCallback((): void => { setLoading(true); void load() }, [load])
  return { range, loading, error, reload }
}
