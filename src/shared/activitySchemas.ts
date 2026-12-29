import * as z from 'zod/v4'
import { MAX_HIDDEN_ACTIVITIES } from './activityChoices'
import { FOCUS_TIMER_DURATION_LIMITS } from './domain'

export const Activity = z
  .string()
  .trim()
  .max(200)
  .regex(/^[^\x00-\x1f]*$/)
export const TaskLink = z
  .string()
  .trim()
  .min(1)
  .max(128)
  .regex(/^[a-zA-Z0-9_-]+$/)
const minutes = (limits: { min: number; max: number }) => z.number().int().min(limits.min).max(limits.max)
export const FocusStart = z.strictObject({
  minutes: minutes(FOCUS_TIMER_DURATION_LIMITS.focus),
  activity: Activity.optional(),
  taskId: TaskLink.optional(),
})
export const ActivityEdit = z.strictObject({ sessionId: z.uuid(), activity: Activity, allMatching: z.boolean() })
export const FocusTimerPreferencesSchema = z
  .strictObject({
    focusMinutes: minutes(FOCUS_TIMER_DURATION_LIMITS.focus),
    breakMinutes: minutes(FOCUS_TIMER_DURATION_LIMITS.break),
    startMode: z.enum(['ask', 'previous', 'blank', 'default']).optional(),
    defaultActivity: Activity.optional(),
    favorites: z.array(minutes(FOCUS_TIMER_DURATION_LIMITS.focus)).min(1).max(12).optional(),
    savedActivities: z.array(Activity.min(1)).max(30).optional(),
    hiddenActivities: z.array(Activity.min(1)).max(MAX_HIDDEN_ACTIVITIES).optional(),
    dailyTarget: z.number().int().min(0).max(1440).optional(),
  })
  .refine((input) => input.startMode !== 'default' || Boolean(input.defaultActivity), 'Enter a default activity.')
