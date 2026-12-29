import { describe, expect, it } from 'vitest'
import type { GoalConflictVersion } from '../../../../shared/domain'
import { goalConflictRows } from './goalConflictRows'

const version: GoalConflictVersion = { deleted: false, title: 'Write', type: 'primary', measure: 'number', stages: null, checklist: null, targetValue: 5, unit: 'posts', deadline: '2026-12-20', periodType: 'week', periodStart: '2026-12-14', parentTitle: null }
const rows = (remote: Partial<GoalConflictVersion>) => goalConflictRows({ goalId: 'id', title: 'Write', local: version, remote: { ...version, ...remote } })

describe('goalConflictRows', () => {
  it('lists only what differs', () => {
    expect(rows({ targetValue: 6, type: 'secondary' })).toEqual([
      { label: 'Type', local: 'Primary', remote: 'Secondary' },
      { label: 'Target', local: '5 posts', remote: '6 posts' },
    ])
  })

  it('shows a deletion as one row', () => {
    expect(rows({ deleted: true, targetValue: 6 })).toEqual([{ label: 'Goal', local: 'Changed', remote: 'Deleted' }])
  })
})
