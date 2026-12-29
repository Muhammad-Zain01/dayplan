import { useState } from 'react'
import { Check } from 'lucide-react'
import type { GoalWithProgress } from '../../../../shared/domain'
import { checklistShares } from '../../../../shared/checklist'
import { errorMessage } from '@/lib/errors'
import { cn } from '@/lib/utils'
import { formatAmount } from './goalText'

const SHOWN_WHEN_COLLAPSED = 5

/** A checklist goal’s items with their share of the goal. Ticking one saves at once. */
export function ChecklistItems({ goal, collapsible = false, onSaved }: { goal: GoalWithProgress; collapsible?: boolean; onSaved?: (goal: GoalWithProgress) => void }) {
  const items = goal.checklist ?? []
  const [showAll, setShowAll] = useState(!collapsible)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const shares = checklistShares(items)
  const done = new Set(goal.progress.doneItemIds)
  const canCollapse = collapsible && items.length > SHOWN_WHEN_COLLAPSED
  const shown = showAll || !canCollapse ? items : items.slice(0, SHOWN_WHEN_COLLAPSED)

  async function toggle(itemId: string): Promise<void> {
    if (saving) return
    setSaving(true)
    setError(null)
    try {
      const saved = await window.dayplan.setGoalChecklistItem(goal.id, itemId, !done.has(itemId))
      onSaved?.(saved)
    } catch (caught) {
      setError(errorMessage(caught, 'The item could not be saved.'))
    } finally {
      setSaving(false)
    }
  }

  return <div>
    <ul className="grid grid-cols-1 gap-0.5">{shown.map((item, index) => {
      const checked = done.has(item.id)
      return <li key={item.id}>
        <button type="button" role="checkbox" aria-checked={checked} disabled={goal.reviewedAt !== null} onClick={() => void toggle(item.id)} className="flex w-full items-start gap-2 rounded-md px-1 py-1 text-left text-xs transition-colors enabled:hover:bg-accent">
          <span aria-hidden="true" className={cn('flex h-4 w-4 shrink-0 items-center justify-center rounded-[5px] border', checked ? 'border-primary bg-primary text-primary-foreground' : 'border-input')}>{checked && <Check size={11} strokeWidth={3} />}</span>
          <span className={cn('min-w-0 flex-1 break-words leading-4', checked && 'text-muted-foreground')}>{item.name}</span>
          <span className="shrink-0 tabular-nums leading-4 text-muted-foreground">{formatAmount(shares[index]!)}%</span>
        </button>
      </li>
    })}</ul>
    {canCollapse && <button type="button" aria-expanded={showAll} onClick={() => setShowAll(!showAll)} className="mt-1 px-1 text-[11px] font-medium text-muted-foreground hover:text-foreground">{showAll ? 'Show fewer' : `Show all ${items.length}`}</button>}
    {error && <p role="alert" className="mt-1 px-1 text-[11px] text-destructive">{error}</p>}
  </div>
}
