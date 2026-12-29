import type { FocusTimerPreferences } from './domain'

const VISIBLE_RECENTS = 12
export const MAX_HIDDEN_ACTIVITIES = 200

/** Activity tags to offer: the default, the saved ones, then recent ones the user hasn't removed. Typing searches every recent one. */
export function activityChoices(preferences: FocusTimerPreferences, recent: readonly string[], query = ''): string[] {
  const hidden = new Set(preferences.hiddenActivities)
  const kept = recent.filter((name) => !hidden.has(name))
  const search = query.trim().toLocaleLowerCase()
  const names = [preferences.defaultActivity, ...(preferences.savedActivities ?? []), ...(search ? kept : kept.slice(0, VISIBLE_RECENTS))]
  return [...new Set(names.filter((name): name is string => Boolean(name)))].filter((name) => name.toLocaleLowerCase().includes(search))
}

/** Stops offering an activity. Past sessions keep their label. */
export function removeActivityChoice(preferences: FocusTimerPreferences, name: string): FocusTimerPreferences {
  const next: FocusTimerPreferences = {
    ...preferences,
    savedActivities: (preferences.savedActivities ?? []).filter((saved) => saved !== name),
    hiddenActivities: [...(preferences.hiddenActivities ?? []).filter((hidden) => hidden !== name), name].slice(-MAX_HIDDEN_ACTIVITIES),
  }
  if (preferences.defaultActivity !== name) return next
  return { ...next, defaultActivity: undefined, startMode: preferences.startMode === 'default' ? 'ask' : preferences.startMode }
}

/** Offers a removed activity again once it is used. Returns the same object when nothing changes. */
export function restoreActivityChoice(preferences: FocusTimerPreferences, name: string): FocusTimerPreferences {
  const used = name.trim()
  if (!preferences.hiddenActivities?.includes(used)) return preferences
  return { ...preferences, hiddenActivities: preferences.hiddenActivities.filter((hidden) => hidden !== used) }
}
