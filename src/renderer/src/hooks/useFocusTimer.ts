import { FocusWorkspace } from '@/modules/focus/ActivityDialog'
import { useContext,useEffect, useRef, useState } from 'react'
import type { FocusTimerSnapshot } from '../../../shared/domain'

export function useFocusTimer(onError: (message: string) => void): FocusTimerSnapshot | null {
  const workspaceId=useContext(FocusWorkspace)
  const [snapshot, setSnapshot] = useState<FocusTimerSnapshot | null>(null)
  const reportError = useRef(onError)
  reportError.current = onError
  useEffect(() => {
    let active = true
    let receivedUpdate = false
    const unsubscribe = window.dayplan.onFocusTimerState((next) => {
      if(next.workspaceId!==workspaceId)return
      receivedUpdate = true
      if (active) setSnapshot(next)
    })
    void window.dayplan.getFocusTimerState()
      .then((current) => { if (active && !receivedUpdate) setSnapshot(current) })
      .catch((caught: unknown) => { if (active) reportError.current(caught instanceof Error ? caught.message : 'Timer state could not be loaded.') })
    return () => { active = false; unsubscribe() }
  }, [workspaceId])
  return snapshot
}
