import { useEffect } from 'react'
import { useSyncStatus } from '@/modules/sync/SyncStatusContext'

const SHORTEST_GAP_MS = 10_000

/** Brings in goals changed in Supabase when the page opens and when the person returns to the window. */
export function useGoalSync(): void {
  const { connection } = useSyncStatus()
  const configured = connection?.configured ?? false

  useEffect(() => {
    if (!configured) return
    let lastStart = 0
    const sync = (): void => {
      if (Date.now() - lastStart < SHORTEST_GAP_MS) return
      lastStart = Date.now()
      // Problems show up in the sync status.
      void window.dayplan.syncNow().catch(() => undefined)
    }
    sync()
    window.addEventListener('focus', sync)
    return () => window.removeEventListener('focus', sync)
  }, [configured])
}
