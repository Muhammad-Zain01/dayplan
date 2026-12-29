export type SyncDecision = 'same' | 'local' | 'remote' | 'both'

export interface SyncVersions {
  /** Content both sides had after the last sync. */
  synced: string | undefined
  local: string
  remote: string
  localIsNewer: boolean
  queued: boolean
}

/** Finds out which side changed since the last sync. */
export function decideSync({ synced, local, remote, localIsNewer, queued }: SyncVersions): SyncDecision {
  if (local === remote) return 'same'
  if (synced === undefined) {
    // Without a remembered copy, an empty queue means this computer changed nothing since its last upload.
    if (!queued) return 'remote'
    return localIsNewer ? 'local' : 'both'
  }
  if (local === synced) return 'remote'
  return remote === synced ? 'local' : 'both'
}
