import type { GoalConflict, GoalConflictVersion } from '../../../../shared/domain'
import { periodLabel } from '../../../../shared/period'
import { formatDateKey } from '../../lib/format'
import { targetText, TYPE_LABELS } from './goalText'

export interface GoalConflictRow {
  label: string
  local: string
  remote: string
}

const FIELDS: ReadonlyArray<{ label: string; text: (version: GoalConflictVersion) => string }> = [
  { label: 'Title', text: (version) => version.title },
  { label: 'Type', text: (version) => TYPE_LABELS[version.type] },
  { label: 'Target', text: targetText },
  { label: 'Due date', text: (version) => formatDateKey(version.deadline, { month: 'short', day: 'numeric', year: 'numeric' }) },
  { label: 'Period', text: (version) => periodLabel(version.periodType, version.periodStart) },
  { label: 'Follows', text: (version) => version.parentTitle ?? 'No goal' },
]

/** Only the parts that differ. */
export function goalConflictRows({ local, remote }: GoalConflict): GoalConflictRow[] {
  if (local.deleted !== remote.deleted) {
    const text = (version: GoalConflictVersion): string => version.deleted ? 'Deleted' : 'Changed'
    return [{ label: 'Goal', local: text(local), remote: text(remote) }]
  }
  return FIELDS.map(({ label, text }) => ({ label, local: text(local), remote: text(remote) })).filter((row) => row.local !== row.remote)
}
