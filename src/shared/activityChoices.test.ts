import { describe, expect, it } from 'vitest'
import { activityChoices, MAX_HIDDEN_ACTIVITIES, removeActivityChoice, restoreActivityChoice } from './activityChoices'
import { FocusTimerPreferencesSchema } from './activitySchemas'
import type { FocusTimerPreferences } from './domain'

const preferences: FocusTimerPreferences = { focusMinutes: 30, breakMinutes: 5, startMode: 'default', defaultActivity: 'Planning', savedActivities: ['Reading'] }
const recent = ['Development', 'Reading', 'Meetings / Dev sync']

describe('activity choices', () => {
  it('lists each activity once and filters while typing', () => {
    expect(activityChoices(preferences, recent)).toEqual(['Planning', 'Reading', 'Development', 'Meetings / Dev sync'])
    expect(activityChoices(preferences, recent, ' DEV ')).toEqual(['Development', 'Meetings / Dev sync'])
    expect(activityChoices(preferences, recent, 'zzz')).toEqual([])
  })

  it('shows twelve recent activities but searches all of them', () => {
    const many = Array.from({ length: 20 }, (_, index) => `Task ${index}`)
    const plain = { focusMinutes: 30, breakMinutes: 5 }
    expect(activityChoices(plain, many)).toHaveLength(12)
    expect(activityChoices(plain, many, 'task 19')).toEqual(['Task 19'])
  })

  it('removes saved, recent and default activities and keeps the settings valid', () => {
    const next = ['Reading', 'Development', 'Planning'].reduce(removeActivityChoice, preferences)
    expect(activityChoices(next, recent)).toEqual(['Meetings / Dev sync'])
    expect(next.startMode).toBe('ask')
    expect(FocusTimerPreferencesSchema.safeParse(next).success).toBe(true)
  })

  it('offers a removed activity again after it is used', () => {
    const removed = removeActivityChoice(preferences, 'Development')
    expect(activityChoices(restoreActivityChoice(removed, ' Development '), recent)).toContain('Development')
    expect(restoreActivityChoice(preferences, 'Development')).toBe(preferences)
  })

  it('limits how many removed names are stored', () => {
    let next = preferences
    for (let index = 0; index <= MAX_HIDDEN_ACTIVITIES; index += 1) next = removeActivityChoice(next, `Name ${index}`)
    expect(next.hiddenActivities).toHaveLength(MAX_HIDDEN_ACTIVITIES)
    expect(FocusTimerPreferencesSchema.safeParse(next).success).toBe(true)
  })
})
