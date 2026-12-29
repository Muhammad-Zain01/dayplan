import { useState, type KeyboardEvent } from 'react'
import { Plus, X } from 'lucide-react'
import type { ChecklistItem, ChecklistItemDraft } from '../../../../shared/domain'
import { checklistShares, checklistWeightProblem } from '../../../../shared/checklist'
import { MAX_CHECKLIST_ITEMS } from '../../../../shared/goalKinds'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { formatAmount, parseAmount } from './goalText'

export interface ChecklistRow {
  key: string
  id?: string | undefined
  name: string
  weight: string
}

const emptyRow = (): ChecklistRow => ({ key: crypto.randomUUID(), name: '', weight: '' })

export function checklistRows(items: readonly ChecklistItem[] | null | undefined): ChecklistRow[] {
  return items ? items.map(({ id, name, weight }) => ({ key: id, id, name, weight: weight === null ? '' : String(weight) })) : [emptyRow()]
}

const filled = (rows: readonly ChecklistRow[]): ChecklistRow[] => rows.filter((row) => row.name.trim() || row.weight.trim())
const typedWeight = (row: ChecklistRow): number | null => row.weight.trim() ? parseAmount(row.weight.replace('%', '')) : null

/** The items to save, without the rows left empty. */
export function checklistFromRows(rows: readonly ChecklistRow[]): ChecklistItemDraft[] {
  return filled(rows).map((row) => ({ id: row.id, name: row.name, weight: typedWeight(row) }))
}

export function ChecklistField({ rows, error, onChange }: { rows: ChecklistRow[]; error: string | undefined; onChange: (rows: ChecklistRow[]) => void }) {
  const [addedKey, setAddedKey] = useState<string | null>(null)
  const used = filled(rows)
  // Half-typed weights count as blank until they are a number.
  const weighted = used.map((row) => ({ weight: typedWeight(row) || null }))
  const shares = new Map(checklistShares(weighted).map((share, index) => [used[index]!.key, share]))
  const problem = checklistWeightProblem(weighted)

  function add(): void {
    if (rows.length >= MAX_CHECKLIST_ITEMS) return
    const row = emptyRow()
    setAddedKey(row.key)
    onChange([...rows, row])
  }

  function change(key: string, changes: Partial<ChecklistRow>): void {
    onChange(rows.map((row) => row.key === key ? { ...row, ...changes } : row))
  }

  /** Enter adds the next item instead of saving the goal. */
  function addOnEnter(event: KeyboardEvent): void {
    if (event.key !== 'Enter') return
    event.preventDefault()
    add()
  }

  return <div className="grid gap-1.5">
    <span className="flex items-baseline justify-between gap-2 text-xs font-medium">Items<span className="font-normal text-muted-foreground">Weight (optional)</span></span>
    <ul className="grid max-h-52 gap-1.5 overflow-y-auto p-0.5">{rows.map((row, index) => <li key={row.key} className="grid grid-cols-[1fr_76px_28px] items-center gap-2">
      <Input aria-label={`Item ${index + 1}`} maxLength={60} placeholder={index === 0 ? 'Speaking' : 'Next item'} autoFocus={row.key === addedKey} value={row.name} onKeyDown={addOnEnter} onChange={(event) => change(row.key, { name: event.target.value })} />
      <Input aria-label={`Weight of item ${index + 1} in percent`} inputMode="decimal" placeholder={shares.has(row.key) ? `${formatAmount(shares.get(row.key)!)}%` : '%'} value={row.weight} onKeyDown={addOnEnter} onChange={(event) => change(row.key, { weight: event.target.value })} className="tabular" />
      <Button type="button" size="icon" variant="ghost" className="h-7 w-7" aria-label={`Remove item ${index + 1}`} disabled={rows.length === 1} onClick={() => onChange(rows.filter((other) => other.key !== row.key))}><X size={13} /></Button>
    </li>)}</ul>
    <Button type="button" size="sm" variant="ghost" className="justify-self-start" disabled={rows.length >= MAX_CHECKLIST_ITEMS} onClick={add}><Plus size={13} />Add item</Button>
    {error || problem
      ? <p role="alert" className="text-[11px] leading-4 text-destructive">{error ?? problem}</p>
      : <p className="text-[11px] leading-4 text-muted-foreground">Ticking an item adds its weight. Blank weights share the rest equally.</p>}
  </div>
}
