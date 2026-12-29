import { describe, expect, it } from 'vitest'
import type { Goal } from './domain'
import { canBeParent, compareGoals, elapsedShare, goalProgress, roundAmount } from './goalProgress'
import { GoalDraftSchema, ProgressEntryDraftSchema } from './goalSchemas'

const draft = { periodType: 'week', periodStart: '2026-12-14', title: ' Write posts ', type: 'secondary', measure: 'number', targetValue: 4, unit: 'posts', deadline: '2026-12-20' }
const goal = (changes: Partial<Goal> = {}): Goal => ({
  id: 'g', workspaceId: 'w', periodType: 'week', periodStart: '2026-12-14', title: 'Write', type: 'secondary', measure: 'number', stages: null, checklist: null, targetValue: 4, unit: 'posts', deadline: '2026-12-20', status: 'active',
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

  it('checks period alignment, deadline, title, and type', () => {
    expect(firstMessage({ ...draft, periodStart: '2026-12-15' })).toBe('Choose the first day of the period.')
    expect(firstMessage({ ...draft, deadline: '2026-12-13' })).toBe('The deadline must be on or after the first day of the period.')
    expect(firstMessage({ ...draft, deadline: '2026-02-30' })).toBe('Choose a valid deadline.')
    expect(firstMessage({ ...draft, title: '' })).toBe('Add a goal title.')
    expect(firstMessage({ ...draft, title: 'x'.repeat(121) })).toBe('The goal title must be 120 characters or less.')
    expect(firstMessage({ ...draft, type: 'urgent' })).toBe('Choose a goal type.')
    expect(GoalDraftSchema.safeParse({ ...draft, status: 'completed' }).success).toBe(false)
  })

  it('sets the target and unit itself for percentage and stages goals', () => {
    const { targetValue: _target, unit: _unit, ...plain } = draft
    expect(GoalDraftSchema.parse({ ...plain, measure: 'percentage' })).toMatchObject({ targetValue: 100, unit: '%', stages: null })
    const stages = [{ name: 'A1', date: '2026-12-15' }, { name: 'A2', date: null }, { name: 'B1', date: '2026-12-19' }]
    expect(GoalDraftSchema.parse({ ...plain, measure: 'stages', stages })).toMatchObject({ targetValue: 2, unit: 'stages', stages: [{ name: 'A1', date: null }, { name: 'A2' }, { name: 'B1' }] })
  })

  it('checks stages', () => {
    const message = (stages: unknown) => firstMessage({ ...draft, measure: 'stages', stages })
    const stage = (name: string, date: string | null = null) => ({ name, date })
    expect(message(null)).toContain('at least two stages')
    expect(message([stage('A1')])).toContain('at least two stages')
    expect(message([stage('A1'), stage('a1')])).toBe('Each stage needs a different name.')
    expect(message([stage('A1'), stage('')])).toBe('Name every stage.')
    expect(message([stage('A1'), stage('A2', '2026-12-19'), stage('B1', '2026-12-18')])).toBe('Put the stage dates in order.')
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

  it('judges stages only against their dates', () => {
    const stages = (first: string | null, second: string | null) => goal({ measure: 'stages', targetValue: 2, stages: [{ name: 'A1', date: null }, { name: 'A2', date: first }, { name: 'B1', date: second }] })
    expect(goalProgress(stages(null, null), 0, '2026-12-18').pace).toBeNull()
    expect(goalProgress(stages('2026-12-16', '2026-12-20'), 0, '2026-12-16').pace).toBe('on_track')
    expect(goalProgress(stages('2026-12-16', '2026-12-20'), 0, '2026-12-17').pace).toBe('behind')
    expect(goalProgress(stages('2026-12-16', '2026-12-20'), 1, '2026-12-17').pace).toBe('on_track')
    expect(goalProgress(stages('2026-12-16', '2026-12-20'), 1, '2026-12-15').pace).toBe('ahead')
    expect(goalProgress(stages('2026-12-16', null), 1, '2026-12-18')).toMatchObject({ percent: 50, pace: 'on_track' })
  })

  it('leaves pace out of a carried percentage', () => {
    const percentage = goal({ measure: 'percentage', targetValue: 100, unit: '%' })
    expect(goalProgress(percentage, 0, '2026-12-18').pace).toBe('behind')
    expect(goalProgress({ ...percentage, carriedFromGoalId: 'before' }, 40, '2026-12-14').pace).toBeNull()
  })

  it('is overdue only after the deadline day and only while active', () => {
    expect(goalProgress(goal({ deadline: '2026-12-18' }), 1, '2026-12-18').isOverdue).toBe(false)
    expect(goalProgress(goal({ deadline: '2026-12-18' }), 1, '2026-12-19').isOverdue).toBe(true)
    expect(goalProgress(goal({ deadline: '2026-12-18', status: 'completed' }), 4, '2026-12-19').isOverdue).toBe(false)
  })

  it('sorts active goals first, then by type, then deadline', () => {
    const goals = [goal({ id: 'done', status: 'completed', type: 'primary' }), goal({ id: 'later', type: 'primary', deadline: '2026-12-20' }), goal({ id: 'support', type: 'supporting', deadline: '2026-12-15' }), goal({ id: 'second', deadline: '2026-12-15' }), goal({ id: 'sooner', type: 'primary', deadline: '2026-12-16' })]
    expect(goals.sort(compareGoals).map((item) => item.id)).toEqual(['sooner', 'later', 'second', 'support', 'done'])
  })

  it('links goals to a longer period that covers them, and only supporting goals within one period', () => {
    const week = { type: 'secondary', periodType: 'week', periodStart: '2026-12-14' } as const
    const supporting = { ...week, type: 'supporting' } as const
    expect(canBeParent({ periodType: 'month', periodStart: '2026-12-01' }, week)).toBe(true)
    expect(canBeParent({ periodType: 'year', periodStart: '2026-01-01' }, week)).toBe(true)
    expect(canBeParent({ periodType: 'month', periodStart: '2026-11-01' }, week)).toBe(false)
    expect(canBeParent(week, supporting)).toBe(true)
    expect(canBeParent(week, week)).toBe(false)
    expect(canBeParent({ periodType: 'week', periodStart: '2026-12-07' }, supporting)).toBe(false)
    expect(canBeParent(week, { type: 'supporting', periodType: 'month', periodStart: '2026-12-01' })).toBe(false)
    expect(canBeParent({ periodType: 'year', periodStart: '2027-01-01' }, { type: 'primary', periodType: 'month', periodStart: '2026-12-01' })).toBe(false)
    const spanning = { type: 'primary', periodType: 'week', periodStart: '2026-11-30' } as const
    expect(canBeParent({ periodType: 'month', periodStart: '2026-11-01' }, spanning)).toBe(true)
    expect(canBeParent({ periodType: 'month', periodStart: '2026-12-01' }, spanning)).toBe(true)
  })
})
