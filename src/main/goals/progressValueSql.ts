import { checklistValue } from '../../shared/checklist'
import type { ChecklistItem } from '../../shared/goalKinds'

/**
 * A goal's current value: the sum of its entries for a number goal, and the latest entry for a percentage
 * or stages goal. Both databases use this, and order ties the same way on every computer.
 */
export function progressValueSql(entriesTable: string, goal: string): string {
  const entries = `FROM ${entriesTable} p WHERE p.goal_id = ${goal}.id AND p.deleted_at IS NULL`
  return `CASE WHEN ${goal}.measure = 'number'
    THEN COALESCE((SELECT SUM(p.amount) ${entries}), 0)
    ELSE COALESCE((SELECT p.amount ${entries} ORDER BY p.recorded_on DESC, p.created_at DESC, p.id LIMIT 1), 0) END`
}

/** The items ticked on a checklist goal, as one comma-separated text. Both databases use this. */
export function tickedItemsSql(entriesTable: string, goal: string): string {
  return `(SELECT string_agg(CAST(p.item_id AS text), ',') FROM ${entriesTable} p WHERE p.goal_id = ${goal}.id AND p.deleted_at IS NULL AND p.item_id IS NOT NULL)`
}

/** A checklist goal’s value comes from the current weights of its ticked items, not from stored amounts. */
export function goalValue(checklist: readonly ChecklistItem[] | null, storedValue: number, tickedItems: string | null): { progressValue: number; doneItemIds: string[] } {
  if (!checklist) return { progressValue: storedValue, doneItemIds: [] }
  const ticked = new Set(tickedItems?.split(',') ?? [])
  const doneItemIds = checklist.filter((item) => ticked.has(item.id)).map((item) => item.id)
  return { progressValue: checklistValue(checklist, doneItemIds), doneItemIds }
}
