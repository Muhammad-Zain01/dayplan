import { useCallback, useEffect, useState } from 'react'
import { Cloud, GitCompare, LoaderCircle, Monitor } from 'lucide-react'
import type { GoalConflict, GoalConflictChoice } from '../../../../shared/domain'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader } from '@/components/ui/dialog'
import { Notice } from '@/components/ui/field'
import { errorMessage } from '@/lib/errors'
import { useSyncStatus } from '@/modules/sync/SyncStatusContext'
import { goalConflictRows } from './goalConflictRows'

/** Asks which version to keep when a goal changed on this computer and in Supabase. */
export function GoalConflicts() {
  const { status } = useSyncStatus()
  const count = status?.goalConflicts ?? 0
  const [conflicts, setConflicts] = useState<GoalConflict[]>([])
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState<{ goalId: string; choice: GoalConflictChoice } | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async (): Promise<void> => {
    try { setConflicts(await window.dayplan.listGoalConflicts()) }
    catch (caught) { setError(errorMessage(caught, 'The changes could not be loaded.')) }
  }, [])

  // A finished sync can also change the values of a goal that is already listed.
  useEffect(() => { void load() }, [count, load, status?.lastSuccessAt])
  useEffect(() => setOpen(count > 0), [count])

  async function choose(goalId: string, choice: GoalConflictChoice): Promise<void> {
    setBusy({ goalId, choice }); setError(null)
    try { await window.dayplan.resolveGoalConflict(goalId, choice) }
    catch (caught) { setError(errorMessage(caught, 'Your choice could not be saved.')) }
    finally { await load(); setBusy(null) }
  }

  if (conflicts.length === 0) return null
  const title = conflicts.length === 1 ? 'This goal changed in two places' : `${conflicts.length} goals changed in two places`
  return <>
    <Notice tone="warning" className="mb-4 items-center justify-between"><span>{title}</span><Button size="sm" variant="outline" className="shrink-0" onClick={() => setOpen(true)}>Choose</Button></Notice>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="w-[min(94vw,520px)]">
        <DialogHeader icon={<GitCompare size={17} />} title={title} description="Pick the version to keep." />
        <div className="grid gap-4 px-5 pb-5 pt-3">
          {error && <Notice tone="error">{error}</Notice>}
          {conflicts.map((conflict) => <ConflictCard key={conflict.goalId} conflict={conflict} disabled={busy !== null} busyChoice={busy?.goalId === conflict.goalId ? busy.choice : null} onChoose={(choice) => void choose(conflict.goalId, choice)} />)}
        </div>
      </DialogContent>
    </Dialog>
  </>
}

function ConflictCard({ conflict, disabled, busyChoice, onChoose }: { conflict: GoalConflict; disabled: boolean; busyChoice: GoalConflictChoice | null; onChoose: (choice: GoalConflictChoice) => void }) {
  const button = (choice: GoalConflictChoice, label: string) => <Button size="sm" variant="outline" className="w-full" disabled={disabled} aria-label={`${label} for ${conflict.title}`} onClick={() => onChoose(choice)}>{busyChoice === choice && <LoaderCircle size={13} className="animate-spin" />}{label}</Button>
  return <section aria-label={conflict.title} className="overflow-hidden rounded-xl border border-border">
    <h3 className="truncate border-b border-border px-3.5 py-2.5 text-[13px] font-semibold">{conflict.title}</h3>
    <table className="w-full table-fixed text-[13px]">
      <thead><tr className="text-left text-xs text-muted-foreground">
        <th scope="col" className="w-[24%] px-3.5 py-2"><span className="sr-only">Field</span></th>
        <th scope="col" className="px-2 py-2 font-medium"><Monitor size={12} aria-hidden="true" className="mr-1.5 inline" />Mine</th>
        <th scope="col" className="px-2 py-2 pr-3.5 font-medium"><Cloud size={12} aria-hidden="true" className="mr-1.5 inline" />Supabase</th>
      </tr></thead>
      <tbody>{goalConflictRows(conflict).map((row) => <tr key={row.label} className="border-t border-border">
        <th scope="row" className="px-3.5 py-2 text-left text-xs font-normal text-muted-foreground">{row.label}</th>
        <td className="break-words px-2 py-2 font-medium">{row.local}</td>
        <td className="break-words px-2 py-2 pr-3.5 font-medium">{row.remote}</td>
      </tr>)}</tbody>
      <tfoot><tr className="border-t border-border bg-muted/40">
        <td />
        <td className="px-2 py-2.5">{button('local', 'Keep mine')}</td>
        <td className="px-2 py-2.5 pr-3.5">{button('remote', 'Use Supabase')}</td>
      </tr></tfoot>
    </table>
  </section>
}
