import type Database from 'better-sqlite3'
import type { Goal, GoalStatus } from '../../shared/domain'
import type { PeriodType } from '../../shared/period'
import { nextUpdatedAt } from '../database/timestamps'

/** A goal together with the sum of its progress entries and the title of the goal it supports. */
export interface GoalRecord {
  goal: Goal
  progressValue: number
  parentTitle: string | null
}

interface GoalRow {
  id: string
  workspace_id: string
  period_type: PeriodType
  period_start: string
  title: string
  target_value: number
  unit: string
  priority: number
  deadline: string
  status: GoalStatus
  completed_at: string | null
  parent_goal_id: string | null
  carried_from_goal_id: string | null
  reviewed_at: string | null
  created_at: string
  updated_at: string
  progress_value: number
  parent_title: string | null
}

const SELECT_GOALS = `
  SELECT g.id, g.workspace_id, g.period_type, g.period_start, g.title, g.target_value, g.unit, g.priority, g.deadline,
    g.status, g.completed_at, g.parent_goal_id, g.carried_from_goal_id, g.reviewed_at, g.created_at, g.updated_at,
    COALESCE((SELECT SUM(p.amount) FROM goal_progress_entries p WHERE p.goal_id = g.id AND p.deleted_at IS NULL), 0) AS progress_value,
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

  hasChildren(goalId: string): boolean {
    return this.database.prepare('SELECT 1 FROM goals WHERE parent_goal_id = ? AND deleted_at IS NULL LIMIT 1').get(goalId) !== undefined
  }

  create(goal: Goal): void {
    this.database.prepare(`
      INSERT INTO goals (id, workspace_id, period_type, period_start, title, target_value, unit, priority, deadline, status,
        completed_at, parent_goal_id, carried_from_goal_id, reviewed_at, created_at, updated_at)
      VALUES (@id, @workspaceId, @periodType, @periodStart, @title, @targetValue, @unit, @priority, @deadline, @status,
        @completedAt, @parentGoalId, @carriedFromGoalId, @reviewedAt, @createdAt, @updatedAt)
    `).run(goal)
  }

  update(goal: Goal): void {
    const result = this.database.prepare(`
      UPDATE goals SET period_type = @periodType, period_start = @periodStart, title = @title, target_value = @targetValue, unit = @unit,
        priority = @priority, deadline = @deadline, status = @status, completed_at = @completedAt, parent_goal_id = @parentGoalId,
        reviewed_at = @reviewedAt, updated_at = @updatedAt
      WHERE id = @id AND workspace_id = @workspaceId AND deleted_at IS NULL
    `).run(goal)
    if (result.changes !== 1) throw new Error('The goal could not be found.')
  }

  /** Marks the goal and its progress as deleted and unlinks goals that pointed to it. */
  softDelete(goal: Goal, now: Date): void {
    this.database.transaction(() => {
      const deletedAt = nextUpdatedAt(goal.updatedAt, now)
      this.database.prepare('UPDATE goals SET deleted_at = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL').run(deletedAt, deletedAt, goal.id)
      const entries = this.database.prepare('SELECT id, updated_at FROM goal_progress_entries WHERE goal_id = ? AND deleted_at IS NULL').all(goal.id) as { id: string; updated_at: string }[]
      const deleteEntry = this.database.prepare('UPDATE goal_progress_entries SET deleted_at = ?, updated_at = ? WHERE id = ?')
      for (const entry of entries) deleteEntry.run(deletedAt, nextUpdatedAt(entry.updated_at, now), entry.id)
      const children = this.database.prepare('SELECT id, updated_at FROM goals WHERE parent_goal_id = ? AND deleted_at IS NULL').all(goal.id) as { id: string; updated_at: string }[]
      const unlinkChild = this.database.prepare('UPDATE goals SET parent_goal_id = NULL, updated_at = ? WHERE id = ?')
      for (const child of children) unlinkChild.run(nextUpdatedAt(child.updated_at, now), child.id)
    }).immediate()
  }

  private toRecords(rows: unknown[]): GoalRecord[] {
    return (rows as GoalRow[]).map((row) => this.toRecord(row))
  }

  private toRecord(row: GoalRow): GoalRecord {
    return {
      goal: {
        id: row.id,
        workspaceId: row.workspace_id,
        periodType: row.period_type,
        periodStart: row.period_start,
        title: row.title,
        targetValue: row.target_value,
        unit: row.unit,
        priority: row.priority,
        deadline: row.deadline,
        status: row.status,
        completedAt: row.completed_at,
        parentGoalId: row.parent_goal_id,
        carriedFromGoalId: row.carried_from_goal_id,
        reviewedAt: row.reviewed_at,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      },
      progressValue: row.progress_value,
      parentTitle: row.parent_title,
    }
  }
}
