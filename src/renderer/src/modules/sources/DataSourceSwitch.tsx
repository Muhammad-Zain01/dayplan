import { Cloud, HardDrive } from 'lucide-react'
import { useEffect } from 'react'
import { Button } from '@/components/ui/button'
import { Notice } from '@/components/ui/field'
import { Segmented } from '@/components/ui/segmented'
import { useSyncStatus } from '@/modules/sync/SyncStatusContext'
import { formatAgo, useNow } from '@/modules/sync/syncText'
import { useReadSource } from './ReadSourceContext'

const OPTIONS = [
  { value: 'local' as const, label: <><HardDrive size={12} aria-hidden="true" />Local</>, title: 'Data on this computer' },
  { value: 'supabase' as const, label: <><Cloud size={12} aria-hidden="true" />Supabase</>, title: 'Your Supabase backup, read-only' },
]

/** Hidden until Supabase is connected. */
export function DataSourceSwitch() {
  const { connection } = useSyncStatus()
  const { source, setSource } = useReadSource()
  const available = connection?.configured ?? false
  useEffect(() => {
    if (connection && !available && source !== 'local') setSource('local')
  }, [available, connection, setSource, source])
  if (!available) return null
  return <Segmented label="Data source" value={source} onChange={setSource} options={OPTIONS} />
}

export function ReadOnlySourceBanner() {
  const { source } = useReadSource()
  const { status } = useSyncStatus()
  const now = useNow()
  if (source !== 'supabase') return null
  const unreadable = status?.unreadableRecords ?? 0
  return <div role="status" data-source-banner className="animate-rise mb-4 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border border-border bg-muted px-4 py-2.5 text-[13px] text-muted-foreground">
    <Cloud size={15} className="shrink-0 text-primary" aria-hidden="true" />
    <span><strong className="font-medium text-foreground">Viewing Supabase backup (read-only)</strong>{status?.lastSuccessAt ? `, last synced ${formatAgo(status.lastSuccessAt, now)}` : ''}</span>
    {unreadable > 0 && <span className="text-warning">{unreadable} {unreadable === 1 ? 'record' : 'records'} could not be read</span>}
  </div>
}

/** A loading problem with the actions that fit the current source. */
export function SourceErrorNotice({ message, onRetry, className }: { message: string; onRetry: () => void; className?: string }) {
  const { source, setSource } = useReadSource()
  return <Notice tone="error" className={`items-center justify-between ${className ?? ''}`}>
    <span>{message}</span>
    <span className="flex shrink-0 gap-1.5">
      <Button size="sm" variant="outline" onClick={onRetry}>Retry</Button>
      {source === 'supabase' && <Button size="sm" onClick={() => setSource('local')}>Switch to Local</Button>}
    </span>
  </Notice>
}
