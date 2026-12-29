import * as z from 'zod/v4'
import { GOAL_MEASURES, GOAL_TYPES } from '../../../shared/goalKinds'
import { GoalDraftSchema, parseChecklist, parseStages, PeriodTypeSchema, ProgressEntryDraftSchema, serializeChecklist, serializeStages } from '../../../shared/goalSchemas'
import { isDateKey } from '../../../shared/period'
import { storable } from '../storable'

const Id = z.string().uuid()
const Instant = z.iso.datetime()
const DateKey = z.string().refine(isDateKey)
const Timestamps = { created_at: Instant, updated_at: Instant, deleted_at: Instant.nullable() }

/** Checks a goal edited outside the app, where the target and stages can disagree. */
function isUsableGoal(row: { period_type: string; period_start: string; title: string; goal_type: string; measure: string; stages: string | null; checklist: string | null; target_value: number; unit: string; deadline: string; parent_goal_id: string | null }): boolean {
  const result = GoalDraftSchema.safeParse({
    periodType: row.period_type, periodStart: row.period_start, title: row.title, type: row.goal_type, measure: row.measure,
    stages: parseStages(row.stages), checklist: parseChecklist(row.checklist), targetValue: row.target_value, unit: row.unit, deadline: row.deadline, parentGoalId: row.parent_goal_id,
  })
  return result.success && result.data.targetValue === row.target_value && result.data.unit === row.unit
}

/** A goal as both databases store it, including deleted ones. */
export const GoalSyncRowSchema = z.object({
  id: Id, workspace_id: Id, period_type: PeriodTypeSchema, period_start: DateKey, title: z.string(), target_value: z.number(), unit: z.string(),
  goal_type: z.enum(GOAL_TYPES), measure: z.enum(GOAL_MEASURES), stages: z.string().nullable(), checklist: z.string().nullable(), deadline: DateKey,
  status: z.enum(['active', 'completed', 'missed', 'dropped', 'carried']), completed_at: Instant.nullable(),
  parent_goal_id: Id.nullable(), carried_from_goal_id: Id.nullable(), reviewed_at: Instant.nullable(), ...Timestamps,
}).refine(isUsableGoal).transform((row) => ({ ...row, stages: serializeStages(parseStages(row.stages)), checklist: serializeChecklist(parseChecklist(row.checklist)) }))
export type GoalSyncRow = z.output<typeof GoalSyncRowSchema>

export const ProgressSyncRowSchema = z.object({
  id: Id, goal_id: Id, item_id: Id.nullable(), amount: z.number(), note: z.string().nullable(), recorded_on: DateKey, ...Timestamps,
}).refine((row) => ProgressEntryDraftSchema.safeParse({ amount: row.amount, note: row.note, recordedOn: row.recorded_on }).success)
export type ProgressSyncRow = z.output<typeof ProgressSyncRowSchema>

const DELETED = 'deleted'

/** The part of a goal a person edits. Status, completion, and reviews follow from other data, so they never cause a conflict. */
export function editableFields(row: GoalSyncRow) {
  const { period_type, period_start, title, goal_type, measure, stages, checklist, target_value, unit, deadline, parent_goal_id, deleted_at } = row
  return { period_type, period_start, title, goal_type, measure, stages, checklist, target_value, unit, deadline, parent_goal_id, deleted_at }
}

/** Newer fields are only added when they hold something, so copies remembered before them still match. */
export function goalContent(row: GoalSyncRow): string {
  if (row.deleted_at) return DELETED
  const { checklist, ...fields } = editableFields(row)
  return JSON.stringify(storable([...Object.values(fields), ...(checklist ? [checklist] : [])]))
}

export function progressContent(row: ProgressSyncRow): string {
  return row.deleted_at ? DELETED : JSON.stringify(storable([row.goal_id, row.amount, row.note, row.recorded_on, ...(row.item_id ? [row.item_id] : [])]))
}
