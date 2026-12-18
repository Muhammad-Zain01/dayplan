import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { SupabaseConnectionStatus, SyncStatus } from '../../../../shared/domain'

interface SyncStatusState {
  connection: SupabaseConnectionStatus | null
  status: SyncStatus | null
  setConnection: (connection: SupabaseConnectionStatus) => void
}

const SyncStatusContext = createContext<SyncStatusState>({ connection: null, status: null, setConnection: () => undefined })

export function SyncStatusProvider({ children }: { children: ReactNode }) {
  const [connection, setConnection] = useState<SupabaseConnectionStatus | null>(null)
  const [status, setStatus] = useState<SyncStatus | null>(null)

  useEffect(() => {
    let active = true
    const unsubscribe = window.dayplan.onSyncStatus(setStatus)
    // Backup is optional: without a status the rest of the app works as if it were not connected.
    void window.dayplan.getSupabaseConnectionStatus().then((next) => { if (active) setConnection(next) }).catch(() => undefined)
    void window.dayplan.getSyncStatus().then((next) => { if (active) setStatus((current) => current ?? next) }).catch(() => undefined)
    return () => { active = false; unsubscribe() }
  }, [])

  const value = useMemo(() => ({ connection, status, setConnection }), [connection, status])
  return <SyncStatusContext.Provider value={value}>{children}</SyncStatusContext.Provider>
}

export function useSyncStatus(): SyncStatusState {
  return useContext(SyncStatusContext)
}
