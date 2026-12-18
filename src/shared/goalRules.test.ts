import { describe, expect, it } from 'vitest'
import type { Goal } from './domain'
import { canBeParent, compareGoals, elapsedShare, goalProgress, roundAmount } from './goalProgress'
import { GoalDraftSchema, ProgressEntryDraftSchema } from './goalSchemas'

const draft = { periodType: 'week', periodStart: '2026-12-14', title: ' Write posts ', targetValue: 4, unit: 'posts', priority: 3, deadline: '2026-12-20' }
const goal = (changes: Partial<Goal> = {}): Goal => ({
  id: 'g', workspaceId: 'w', periodType: 'week', periodStart: '2026-12-14', title: 'Write', targetValue: 4, unit: 'posts', priority: 1, deadline: '2026-12-20', status: 'active',
  completedAt: null, parentGoalId: null, carriedFromGoalId: null, reviewedAt: null, createdAt: '2026-12-14T00:00:00.000Z', updatedAt: '2026-12-14T00:00:00.000Z', ...changes,
})
const firstMessage = (input: unknown): string | undefined => GoalDraftSchema.safeParse(input).error?.issues[0]?.message

describe('goal validation', () => {
  it('accepts a measurable goal and trims its text', () => {
    expect(GoalDraftSchema.parse(draft).title).toBe('Write posts')
    expect(GoalDraftSchema.safeParse({ ...draft, targetValue: 0.07 }).success).toBe(true)
    expect(GoalDraftSchema.safeParse({ ...draft, targetValue: 1_000_000 }).success).toBe(true)
  })

  it('needs a numeric target and a unit', () => {
    expect(firstMessage({ ...draft, targetValue: undefined })).toBe('Enter a number for the target.')
    expect(firstMessage({ ...draft, targetValue: '4' })).toBe('Enter a number for the target.')
    expect(firstMessage({ ...draft, targetValue: Number.NaN })).toBe('Enter a number for the target.')
    expect(firstMessage({ ...draft, targetValue: 0 })).toBe('The target must be more than 0.')
    expect(firstMessage({ ...draft, targetValue: 1_000_001 })).toBe('The target must be 1,000,000 or less.')
    expect(firstMessage({ ...draft, targetValue: 1.234 })).toBe('Use at most two decimals for the target.')
    expect(firstMessage({ ...draft, unit: '  ' })).toBe('Add a unit, such as hours or pages.')
  })

  it('checks period alignment, deadline, title, and priority', () => {
    expect(firstMessage({ ...draft, periodStart: '2026-12-15' })).toBe('Choose the first day of the period.')
    expect(firstMessage({ ...draft, deadline: '2026-12-13' })).toBe('The deadline must be on or after the first day of the period.')
    expect(firstMessage({ ...draft, deadline: '2026-02-30' })).toBe('Choose a valid deadline.')
    expect(firstMessage({ ...draft, title: '' })).toBe('Add a goal title.')
    expect(firstMessage({ ...draft, title: 'x'.repeat(121) })).toBe('The goal title must be 120 characters or less.')
    expect(firstMessage({ ...draft, priority: 5 })).toBe('Choose a priority from P1 to P4.')
    expect(GoalDraftSchema.safeParse({ ...draft, status: 'completed' }).success).toBe(false)
  })

  it('validates progress entries', () => {
    expect(ProgressEntryDraftSchema.safeParse({ amount: 0.5, recordedOn: '2026-12-18' }).success).toBe(true)
    for (const entry of [{ amount: 0, recordedOn: '2026-12-18' }, { amount: -1, recordedOn: '2026-12-18' }, { amount: 1.005, recordedOn: '2026-12-18' }, { amount: 1, recordedOn: 'today' }, { amount: 1, recordedOn: '2026-12-18', note: 'x'.repeat(281) }]) {
      expect(ProgressEntryDraftSchema.safeParse(entry).success).toBe(false)
    }
  })
})

describe('goal progress', () => {
  it('keeps two-decimal sums exact and allows more than 100%', () => {
    expect(roundAmount(0.1 + 0.2)).toBe(0.3)
    expect(goalProgress(goal(), 3, '2026-12-18')).toMatchObject({ value: 3, percent: 75, remaining: 1 })
    expect(goalProgress(goal(), 6, '2026-12-18')).toMatchObject({ percent: 150, remaining: 0, pace: 'ahead' })
    expect(goalProgress(goal({ targetValue: 3 }), 2.99, '2026-12-18').percent).toBe(99)
  })

  it('compares progress with the time used, at the edges of the period', () => {
    expect(elapsedShare('week', '2026-12-14', '2026-12-13')).toBe(0)
    expect(elapsedShare('week', '2026-12-14', '2026-12-14')).toBe(0)
    expect(elapsedShare('week', '2026-12-14', '2026-12-20')).toBeCloseTo(6 / 7)
    expect(elapsedShare('week', '2026-12-14', '2026-12-21')).toBe(1)
    expect(goalProgress(goal(), 0, '2026-12-14').pace).toBe('on_track')
    expect(goalProgress(goal(), 0, '2026-12-16').pace).toBe('behind')
    expect(goalProgress(goal(), 2, '2026-12-17').pace).toBe('on_track')
    expect(goalProgress(goal(), 2, '2026-12-15').pace).toBe('ahead')
    expect(goalProgress(goal(), 3, '2026-12-21').pace).toBe('behind')
  })

  it('is overdue only after the deadline day and only while active', () => {
    expect(goalProgress(goal({ deadline: '2026-12-18' }), 1, '2026-12-18').isOverdue).toBe(false)
    expect(goalProgress(goal({ deadline: '2026-12-18' }), 1, '2026-12-19').isOverdue).toBe(true)
    expect(goalProgress(goal({ deadline: '2026-12-18', status: 'completed' }), 4, '2026-12-19').isOverdue).toBe(false)
  })

  it('sorts active goals first, then by priority, then deadline', () => {
    const goals = [goal({ id: 'done', status: 'completed', priority: 4 }), goal({ id: 'later', priority: 3, deadline: '2026-12-20' }), goal({ id: 'low', priority: 1, deadline: '2026-12-15' }), goal({ id: 'sooner', priority: 3, deadline: '2026-12-16' })]
    expect(goals.sort(compareGoals).map((item) => item.id)).toEqual(['sooner', 'later', 'low', 'done'])
  })

  it('links goals only to a longer period that covers them', () => {
    const week = { periodType: 'week', periodStart: '2026-12-14' } as const
    expect(canBeParent({ periodType: 'month', periodStart: '2026-12-01' }, week)).toBe(true)
    expect(canBeParent({ periodType: 'year', periodStart: '2026-01-01' }, week)).toBe(true)
    expect(canBeParent({ periodType: 'month', periodStart: '2026-11-01' }, week)).toBe(false)
    expect(canBeParent({ periodType: 'week', periodStart: '2026-12-14' }, week)).toBe(false)
    expect(canBeParent({ periodType: 'year', periodStart: '2027-01-01' }, { periodType: 'month', periodStart: '2026-12-01' })).toBe(false)
    const spanning = { periodType: 'week', periodStart: '2026-11-30' } as const
    expect(canBeParent({ periodType: 'month', periodStart: '2026-11-01' }, spanning)).toBe(true)
    expect(canBeParent({ periodType: 'month', periodStart: '2026-12-01' }, spanning)).toBe(true)
  })
})
