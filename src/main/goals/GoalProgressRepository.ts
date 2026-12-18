import type Database from 'better-sqlite3'
import type { GoalProgressEntry } from '../../shared/domain'
import { roundAmount } from '../../shared/goalProgress'
import { nextUpdatedAt } from '../database/timestamps'

interface ProgressRow {
  id: string
  goal_id: string
  amount: number
  note: string | null
  recorded_on: string
  created_at: string
}

export class GoalProgressRepository {
  constructor(private readonly database: Database.Database) {}

  listByGoal(goalId: string): GoalProgressEntry[] {
    const rows = this.database.prepare(`
      SELECT id, goal_id, amount, note, recorded_on, created_at FROM goal_progress_entries
      WHERE goal_id = ? AND deleted_at IS NULL ORDER BY recorded_on DESC, created_at DESC, id
    `).all(goalId) as ProgressRow[]
    return rows.map((row) => ({ id: row.id, goalId: row.goal_id, amount: row.amount, note: row.note, recordedOn: row.recorded_on, createdAt: row.created_at }))
  }

  totalByGoal(goalId: string): number {
    const row = this.database.prepare('SELECT COALESCE(SUM(amount), 0) AS total FROM goal_progress_entries WHERE goal_id = ? AND deleted_at IS NULL').get(goalId) as { total: number }
    return roundAmount(row.total)
  }

  add(entry: GoalProgressEntry): void {
    this.database.prepare(`
      INSERT INTO goal_progress_entries (id, goal_id, amount, note, recorded_on, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(entry.id, entry.goalId, entry.amount, entry.note, entry.recordedOn, entry.createdAt, entry.createdAt)
  }

  softDelete(goalId: string, entryId: string, now: Date): boolean {
    const row = this.database.prepare('SELECT updated_at FROM goal_progress_entries WHERE id = ? AND goal_id = ? AND deleted_at IS NULL')
      .get(entryId, goalId) as { updated_at: string } | undefined
    if (!row) return false
    const deletedAt = nextUpdatedAt(row.updated_at, now)
    this.database.prepare('UPDATE goal_progress_entries SET deleted_at = ?, updated_at = ? WHERE id = ?').run(deletedAt, deletedAt, entryId)
    return true
  }
}
