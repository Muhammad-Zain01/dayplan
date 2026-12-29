export const GOAL_TYPES = ['primary', 'secondary', 'supporting'] as const
export type GoalType = typeof GOAL_TYPES[number]

export const GOAL_MEASURES = ['number', 'percentage', 'stages', 'checklist'] as const
export type GoalMeasure = typeof GOAL_MEASURES[number]

export const MAX_STAGES = 20
export const MAX_CHECKLIST_ITEMS = 30
/** Percentage and checklist goals are both done at 100. */
export const PERCENTAGE_TARGET = 100

export interface GoalStage {
  name: string
  /** Optional day by which to reach this stage. */
  date: string | null
}

export interface ChecklistItem {
  id: string
  name: string
  /** Share of the goal in percent. Items without one split what is left equally. */
  weight: number | null
}

/** An item being saved. A new one has no ID yet. */
export interface ChecklistItemDraft {
  id?: string | undefined
  name: string
  weight?: number | null | undefined
}
