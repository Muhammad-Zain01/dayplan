import type Database from 'better-sqlite3'
import type { Goal, GoalStatus } from '../../shared/domain'
import type { GoalMeasure, GoalType } from '../../shared/goalKinds'
import { parseChecklist, parseStages, serializeChecklist, serializeStages } from '../../shared/goalSchemas'
import type { PeriodType } from '../../shared/period'
import { nextUpdatedAt } from '../database/timestamps'
import { goalValue, progressValueSql, tickedItemsSql } from './progressValueSql'

/** A goal together with its progress and the title of the goal it follows. */
export interface GoalRecord {
  goal: Goal
  progressValue: number
  parentTitle: string | null
  doneItemIds: string[]
}

interface GoalRow {
  id: string
  workspace_id: string
  period_type: PeriodType
  period_start: string
  title: string
  target_value: number
  unit: string
  goal_type: GoalType
  measure: GoalMeasure
  stages: string | null
  checklist: string | null
  deadline: string
  status: GoalStatus
  completed_at: string | null
  parent_goal_id: string | null
  carried_from_goal_id: string | null
  reviewed_at: string | null
  created_at: string
  updated_at: string
  progress_value: number
  ticked_items: string | null
  parent_title: string | null
}

const SELECT_GOALS = `
  SELECT g.id, g.workspace_id, g.period_type, g.period_start, g.title, g.target_value, g.unit, g.goal_type, g.measure, g.stages, g.checklist, g.deadline,
    g.status, g.completed_at, g.parent_goal_id, g.carried_from_goal_id, g.reviewed_at, g.created_at, g.updated_at,
    ${progressValueSql('goal_progress_entries', 'g')} AS progress_value,
    ${tickedItemsSql('goal_progress_entries', 'g')} AS ticked_items,
    (SELECT parent.title FROM goals parent WHERE parent.id = g.parent_goal_id AND parent.deleted_at IS NULL) AS parent_title
  FROM goals g WHERE g.deleted_at IS NULL`

export class GoalRepository {
  constructor(private readonly database: Database.Database) {}

  get(workspaceId: string, goalId: string): GoalRecord | null {
    const row = this.database.prepare(`${SELECT_GOALS} AND g.workspace_id = ? AND g.id = ?`).get(workspaceId, goalId) as GoalRow | undefined
    return row ? this.toRecord(row) : null
  }

  listByPeriod(workspaceId: string, periodType: PeriodType, periodStart: string): GoalRecord[] {
    return this.toRecords(this.database.prepare(`${SELECT_GOALS} AND g.workspace_id = ? AND g.period_type = ? AND g.period_start = ?`)
      .all(workspaceId, periodType, periodStart))
  }

  listByIds(workspaceId: string, goalIds: readonly string[]): GoalRecord[] {
    if (goalIds.length === 0) return []
    return this.toRecords(this.database.prepare(`${SELECT_GOALS} AND g.workspace_id = ? AND g.id IN (SELECT value FROM json_each(?))`)
      .all(workspaceId, JSON.stringify(goalIds)))
  }

  /** Goals whose deadline falls on or after `from` and before `to`. */
  listByDeadline(workspaceId: string, from: string, to: string): GoalRecord[] {
    return this.toRecords(this.database.prepare(`${SELECT_GOALS} AND g.workspace_id = ? AND g.deadline >= ? AND g.deadline < ?`)
      .all(workspaceId, from, to))
  }

  /** Goals that follow any of these, without the ones that moved on to a later period. */
  listLinked(workspaceId: string, parentIds: readonly string[]): GoalRecord[] {
    if (parentIds.length === 0) return []
    return this.toRecords(this.database.prepare(`${SELECT_GOALS} AND g.workspace_id = ? AND g.status <> 'carried' AND g.parent_goal_id IN (SELECT value FROM json_each(?))`)
      .all(workspaceId, JSON.stringify(parentIds)))
  }

  /** The goal that continues this one in a later period, if it was carried over. */
  findContinuation(workspaceId: string, goalId: string): Goal | null {
    const row = this.database.prepare(`${SELECT_GOALS} AND g.workspace_id = ? AND g.carried_from_goal_id = ?`).get(workspaceId, goalId) as GoalRow | undefined
    return row ? this.toRecord(row).goal : null
  }

  hasChildren(goalId: string): boolean {
    return this.database.prepare('SELECT 1 FROM goals WHERE parent_goal_id = ? AND deleted_at IS NULL LIMIT 1').get(goalId) !== undefined
  }

  create(goal: Goal): void {
    this.database.prepare(`
      INSERT INTO goals (id, workspace_id, period_type, period_start, title, goal_type, measure, stages, checklist, target_value, unit, deadline, status,
        completed_at, parent_goal_id, carried_from_goal_id, reviewed_at, created_at, updated_at)
      VALUES (@id, @workspaceId, @periodType, @periodStart, @title, @type, @measure, @stages, @checklist, @targetValue, @unit, @deadline, @status,
        @completedAt, @parentGoalId, @carriedFromGoalId, @reviewedAt, @createdAt, @updatedAt)
    `).run(this.toParams(goal))
  }

  update(goal: Goal): void {
    const result = this.database.prepare(`
      UPDATE goals SET period_type = @periodType, period_start = @periodStart, title = @title, target_value = @targetValue, unit = @unit,
        goal_type = @type, measure = @measure, stages = @stages, checklist = @checklist, deadline = @deadline, status = @status, completed_at = @completedAt, parent_goal_id = @parentGoalId,
        reviewed_at = @reviewedAt, updated_at = @updatedAt
      WHERE id = @id AND workspace_id = @workspaceId AND deleted_at IS NULL
    `).run(this.toParams(goal))
    if (result.changes !== 1) throw new Error('The goal could not be found.')
  }

  /** Marks the goal and its progress as deleted. Goals that followed it lose the link, and supporting ones become secondary. */
  softDelete(goal: Goal, now: Date): void {
    this.database.transaction(() => {
      const deletedAt = nextUpdatedAt(goal.updatedAt, now)
      this.database.prepare('UPDATE goals SET deleted_at = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL').run(deletedAt, deletedAt, goal.id)
      const entries = this.database.prepare('SELECT id, updated_at FROM goal_progress_entries WHERE goal_id = ? AND deleted_at IS NULL').all(goal.id) as { id: string; updated_at: string }[]
      const deleteEntry = this.database.prepare('UPDATE goal_progress_entries SET deleted_at = ?, updated_at = ? WHERE id = ?')
      for (const entry of entries) deleteEntry.run(deletedAt, nextUpdatedAt(entry.updated_at, now), entry.id)
      const children = this.database.prepare('SELECT id, updated_at FROM goals WHERE parent_goal_id = ? AND deleted_at IS NULL').all(goal.id) as { id: string; updated_at: string }[]
      const unlinkChild = this.database.prepare(`
        UPDATE goals SET parent_goal_id = NULL, updated_at = ?,
          goal_type = CASE WHEN goal_type = 'supporting' AND reviewed_at IS NULL THEN 'secondary' ELSE goal_type END
        WHERE id = ?`)
      for (const child of children) unlinkChild.run(nextUpdatedAt(child.updated_at, now), child.id)
    }).immediate()
  }

  private toParams(goal: Goal): Omit<Goal, 'stages' | 'checklist'> & { stages: string | null; checklist: string | null } {
    return { ...goal, stages: serializeStages(goal.stages), checklist: serializeChecklist(goal.checklist) }
  }

  private toRecords(rows: unknown[]): GoalRecord[] {
    return (rows as GoalRow[]).map((row) => this.toRecord(row))
  }

  private toRecord(row: GoalRow): GoalRecord {
    const checklist = parseChecklist(row.checklist)
    return {
      goal: {
        id: row.id,
        workspaceId: row.workspace_id,
        periodType: row.period_type,
        periodStart: row.period_start,
        title: row.title,
        targetValue: row.target_value,
        unit: row.unit,
        type: row.goal_type,
        measure: row.measure,
        stages: parseStages(row.stages),
        checklist,
        deadline: row.deadline,
        status: row.status,
        completedAt: row.completed_at,
        parentGoalId: row.parent_goal_id,
        carriedFromGoalId: row.carried_from_goal_id,
        reviewedAt: row.reviewed_at,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      },
      ...goalValue(checklist, row.progress_value, row.ticked_items),
      parentTitle: row.parent_title,
    }
  }
}
