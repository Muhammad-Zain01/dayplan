import type Database from 'better-sqlite3'
import type { ChecklistItem, GoalProgressEntry } from '../../shared/domain'
import { roundAmount } from '../../shared/goalProgress'
import { nextUpdatedAt } from '../database/timestamps'
import { goalValue, progressValueSql, tickedItemsSql } from './progressValueSql'

interface ProgressRow {
  id: string
  goal_id: string
  item_id: string | null
  amount: number
  note: string | null
  recorded_on: string
  created_at: string
}

export class GoalProgressRepository {
  constructor(private readonly database: Database.Database) {}

  listByGoal(goalId: string): GoalProgressEntry[] {
    const rows = this.database.prepare(`
      SELECT id, goal_id, item_id, amount, note, recorded_on, created_at FROM goal_progress_entries
      WHERE goal_id = ? AND deleted_at IS NULL ORDER BY recorded_on DESC, created_at DESC, id
    `).all(goalId) as ProgressRow[]
    return rows.map((row) => ({ id: row.id, goalId: row.goal_id, itemId: row.item_id, amount: row.amount, note: row.note, recordedOn: row.recorded_on, createdAt: row.created_at }))
  }

  /** Pass the checklist when it is about to be saved, so its new weights are used. */
  valueByGoal(goalId: string, checklist: readonly ChecklistItem[] | null = null): number {
    const row = this.database.prepare(`
      SELECT ${progressValueSql('goal_progress_entries', 'g')} AS value, ${tickedItemsSql('goal_progress_entries', 'g')} AS ticked
      FROM goals g WHERE g.id = ?
    `).get(goalId) as { value: number; ticked: string | null } | undefined
    return roundAmount(goalValue(checklist, row?.value ?? 0, row?.ticked ?? null).progressValue)
  }

  add(entry: GoalProgressEntry): void {
    this.database.prepare(`
      INSERT INTO goal_progress_entries (id, goal_id, item_id, amount, note, recorded_on, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(entry.id, entry.goalId, entry.itemId, entry.amount, entry.note, entry.recordedOn, entry.createdAt, entry.createdAt)
  }

  /** Unticks checklist items by removing every entry that ticked them, from any computer. */
  removeTicks(goalId: string, itemIds: readonly string[], now: Date): void {
    const ticks = this.database.prepare(`
      SELECT id FROM goal_progress_entries WHERE goal_id = ? AND deleted_at IS NULL AND item_id IN (SELECT value FROM json_each(?))
    `).pluck().all(goalId, JSON.stringify(itemIds)) as string[]
    for (const entryId of ticks) this.softDelete(goalId, entryId, now)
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
