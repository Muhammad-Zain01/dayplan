import { describe, expect, it } from 'vitest'
import { checklistShares, checklistValue, checklistWeightProblem } from './checklist'
import { GoalDraftSchema, parseChecklist } from './goalSchemas'

const items = (...weights: Array<number | null>) => weights.map((weight, index) => ({ id: String(index), name: `Item ${index}`, weight }))
const draft = { periodType: 'week', periodStart: '2026-12-14', title: 'English', type: 'secondary', measure: 'checklist', deadline: '2026-12-20' }
const firstMessage = (checklist: unknown): string | undefined => GoalDraftSchema.safeParse({ ...draft, checklist }).error?.issues[0]?.message

describe('checklist weights', () => {
  it('splits what is left equally between items without a weight', () => {
    expect(checklistShares(items(null, null, null))).toEqual([33.34, 33.33, 33.33])
    expect(checklistShares(items(10, null, 20, null))).toEqual([10, 35, 20, 35])
    expect(checklistShares(items(null, null, null, null, null, null, null)).reduce((sum, share) => sum + Math.round(share * 100), 0)).toBe(10_000)
  })

  it('reaches exactly 100 when everything is ticked', () => {
    const list = items(null, null, null)
    expect(checklistValue(list, ['0', '1', '2'])).toBe(100)
    expect(checklistValue(list, ['1', 'gone'])).toBe(33.33)
  })

  it('needs weights that can make up 100', () => {
    expect(checklistWeightProblem(items(60, 40))).toBeNull()
    expect(checklistWeightProblem(items(60, 30))).toContain('add up to 90%')
    expect(checklistWeightProblem(items(80, 30))).toContain('100% or less')
    expect(checklistWeightProblem(items(100, null))).toContain('nothing for the items without one')
  })

  it('checks the items of a goal', () => {
    expect(GoalDraftSchema.parse({ ...draft, checklist: [{ name: ' Grammar ' }] })).toMatchObject({ checklist: [{ name: 'Grammar', weight: null }], targetValue: 100, unit: '%', stages: null })
    expect(firstMessage(undefined)).toBe('Add at least one item.')
    expect(firstMessage([])).toBe('Add at least one item.')
    expect(firstMessage([{ name: 'a' }, { name: 'A' }])).toBe('Each item needs a different name.')
    expect(firstMessage([{ name: 'a', weight: 0 }])).toBe('Each weight must be more than 0%.')
    expect(parseChecklist('[{"name":"No ID","weight":null}]')).toBeNull()
    expect(parseChecklist('not json')).toBeNull()
  })
})
