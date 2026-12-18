import { useCallback, useEffect, useState } from 'react'
import { History, LoaderCircle, Trash2 } from 'lucide-react'
import type { GoalProgressEntry, GoalWithProgress, ReadSource } from '../../../../shared/domain'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader } from '@/components/ui/dialog'
import { Notice } from '@/components/ui/field'
import { errorMessage } from '@/lib/errors'
import { formatDateKey } from '@/lib/format'
import { formatAmount } from './goalText'

export function GoalProgressHistory({ goal, source, onClose }: { goal: GoalWithProgress | null; source: ReadSource; onClose: () => void }) {
  return <Dialog open={goal !== null} onOpenChange={(open) => { if (!open) onClose() }}>
    <DialogContent className="w-[min(92vw,440px)]">{goal && <ProgressList key={goal.id} goal={goal} source={source} />}</DialogContent>
  </Dialog>
}

function ProgressList({ goal, source }: { goal: GoalWithProgress; source: ReadSource }) {
  const [entries, setEntries] = useState<GoalProgressEntry[] | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const canEdit = source === 'local' && goal.reviewedAt === null

  const load = useCallback(async (): Promise<void> => {
    try {
      setEntries(await window.dayplan.listGoalProgress(goal.id, source))
    } catch (caught) {
      setError(errorMessage(caught, 'Progress could not be loaded.'))
    }
  }, [goal.id, source])
  useEffect(() => { void load() }, [load])

  async function remove(entry: GoalProgressEntry): Promise<void> {
    setBusyId(entry.id)
    setError(null)
    try {
      await window.dayplan.removeGoalProgress(goal.id, entry.id)
      await load()
    } catch (caught) {
      setError(errorMessage(caught, 'The entry could not be removed.'))
    } finally {
      setBusyId(null)
    }
  }

  return <>
    <DialogHeader icon={<History size={17} />} title="Progress" description={goal.title} />
    <div className="px-5 pb-5 pt-3">
      {error && <Notice tone="error" className="mb-3">{error}</Notice>}
      {entries === null ? !error && <div className="flex justify-center py-8"><LoaderCircle size={18} className="animate-spin text-muted-foreground" /></div>
        : entries.length === 0 ? <p className="py-8 text-center text-[13px] text-muted-foreground">No progress logged yet.</p>
          : <ul className="max-h-[50vh] divide-y divide-border overflow-y-auto rounded-xl border border-border">{entries.map((entry) => <li key={entry.id} className="flex items-center gap-3 px-3 py-2.5">
            <div className="min-w-0 flex-1">
              <div className="text-[13px] font-medium tabular-nums">+{formatAmount(entry.amount)} {goal.unit}</div>
              {entry.note && <p className="break-words text-xs text-muted-foreground">{entry.note}</p>}
            </div>
            <span className="shrink-0 text-xs text-muted-foreground">{formatDateKey(entry.recordedOn, { weekday: 'short', month: 'short', day: 'numeric' })}</span>
            {canEdit && <Button size="icon" variant="ghost" className="h-7 w-7 hover:bg-destructive-soft hover:text-destructive" disabled={busyId !== null} aria-label={`Remove ${formatAmount(entry.amount)} ${goal.unit} from ${formatDateKey(entry.recordedOn, { month: 'long', day: 'numeric' })}`} onClick={() => void remove(entry)}><Trash2 size={13} /></Button>}
          </li>)}</ul>}
    </div>
  </>
}
