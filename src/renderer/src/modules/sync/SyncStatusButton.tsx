import { cn } from '@/lib/utils'
import { useSyncStatus } from './SyncStatusContext'
import { shortSyncText, syncText, syncTone, useNow, type SyncTone } from './syncText'

const TONES: Record<SyncTone, string> = {
  ok: 'bg-success text-success',
  busy: 'live-dot bg-primary text-primary',
  waiting: 'bg-warning text-warning',
  problem: 'bg-destructive text-destructive',
}

/** Backup state at a glance. It only appears once Supabase is connected. */
export function SyncStatusButton({ onOpen }: { onOpen: () => void }) {
  const { status } = useSyncStatus()
  const now = useNow()
  if (!status || status.state === 'not_configured') return null
  return <button type="button" onClick={onOpen} title={status.error && status.state === 'error' ? status.error.message : syncText(status, now)} aria-label={`Supabase backup: ${shortSyncText(status)}. Open backup settings.`} className="flex h-8 items-center gap-2.5 rounded-[10px] px-2.5 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground max-[960px]:w-10 max-[960px]:justify-center max-[960px]:px-0">
    <span className="flex w-4 shrink-0 justify-center"><span className={cn('h-2 w-2 rounded-full', TONES[syncTone(status)])} /></span>
    <span className="truncate max-[960px]:hidden">{shortSyncText(status)}</span>
  </button>
}
