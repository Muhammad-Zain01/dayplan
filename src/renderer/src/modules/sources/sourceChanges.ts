import type { ReadSource } from '../../../../shared/domain'

/** Calls `reload` when the shown source has new data: after a local edit, or after a finished sync. */
export function subscribeToSource(source: ReadSource, reload: () => void): () => void {
  if (source === 'local') return window.dayplan.onDataChanged(reload)
  let lastSuccessAt: string | null | undefined
  return window.dayplan.onSyncStatus((status) => {
    if (lastSuccessAt !== undefined && status.lastSuccessAt !== lastSuccessAt) reload()
    lastSuccessAt = status.lastSuccessAt
  })
}
