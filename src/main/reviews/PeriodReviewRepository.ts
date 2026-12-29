import type Database from 'better-sqlite3'
import type { DueReview, PeriodReview, ReviewNextAction, ReviewOutcome } from '../../shared/domain'
import { periodEndExclusive, type PeriodType } from '../../shared/period'
import type { ReviewHistoryFilter } from '../../shared/reviewSchemas'
import type { ReviewReader } from '../sources/ReadSourceSelector'

export interface PeriodReviewItem {
  id: string
  goalId: string
  finalValue: number
  targetValue: number
  outcome: ReviewOutcome
  nextAction: ReviewNextAction | null
  carriedGoalId: string | null
}

interface ReviewRow {
  id: string
  period_type: PeriodType
  period_start: string
  period_end: string
  goals_total: number
  goals_completed: number
  completed_at: string
}

export class PeriodReviewRepository implements ReviewReader {
  constructor(private readonly database: Database.Database) {}

  create(workspaceId: string, review: PeriodReview, items: readonly PeriodReviewItem[]): void {
    this.database.transaction(() => {
      this.database.prepare(`
        INSERT INTO period_reviews (id, workspace_id, period_type, period_start, period_end, goals_total, goals_completed, completed_at, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(review.id, workspaceId, review.periodType, review.periodStart, review.periodEnd, review.goalsTotal, review.goalsCompleted, review.completedAt, review.completedAt, review.completedAt)
      const insertItem = this.database.prepare(`
        INSERT INTO period_review_items (id, review_id, goal_id, final_value, target_value, outcome, next_action, carried_goal_id, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      for (const item of items) insertItem.run(item.id, review.id, item.goalId, item.finalValue, item.targetValue, item.outcome, item.nextAction, item.carriedGoalId, review.completedAt, review.completedAt)
    })()
  }

  exists(workspaceId: string, periodType: PeriodType, periodStart: string): boolean {
    return this.database.prepare(`
      SELECT 1 FROM period_reviews WHERE workspace_id = ? AND period_type = ? AND period_start = ? AND deleted_at IS NULL
    `).get(workspaceId, periodType, periodStart) !== undefined
  }

  listHistory(workspaceId: string, { periodType, from, to, limit }: ReviewHistoryFilter): PeriodReview[] {
    const rows = this.database.prepare(`
      SELECT id, period_type, period_start, period_end, goals_total, goals_completed, completed_at FROM period_reviews
      WHERE workspace_id = @workspaceId AND deleted_at IS NULL
        AND (@periodType IS NULL OR period_type = @periodType)
        AND (@from IS NULL OR period_end > @from) AND (@to IS NULL OR period_start < @to)
      ORDER BY period_start DESC, period_type LIMIT @limit
    `).all({ workspaceId, periodType: periodType ?? null, from: from ?? null, to: to ?? null, limit }) as ReviewRow[]
    return rows.map((row) => ({
      id: row.id,
      periodType: row.period_type,
      periodStart: row.period_start,
      periodEnd: row.period_end,
      goalsTotal: row.goals_total,
      goalsCompleted: row.goals_completed,
      completedAt: row.completed_at,
    }))
  }

  /** Periods with at least one goal that started before the given period and have no review. */
  listUnreviewed(workspaceId: string, periodType: PeriodType, currentPeriodStart: string): DueReview[] {
    const rows = this.database.prepare(`
      SELECT g.period_start, COUNT(*) AS goals_total, SUM(g.status = 'completed') AS goals_completed
      FROM goals g
      WHERE g.workspace_id = ? AND g.period_type = ? AND g.period_start < ? AND g.deleted_at IS NULL
        AND NOT EXISTS (
          SELECT 1 FROM period_reviews r
          WHERE r.workspace_id = g.workspace_id AND r.period_type = g.period_type AND r.period_start = g.period_start AND r.deleted_at IS NULL
        )
      GROUP BY g.period_start ORDER BY g.period_start
    `).all(workspaceId, periodType, currentPeriodStart) as { period_start: string; goals_total: number; goals_completed: number }[]
    return rows.map((row) => ({
      periodType,
      periodStart: row.period_start,
      periodEnd: periodEndExclusive(periodType, row.period_start),
      goalsTotal: row.goals_total,
      goalsCompleted: row.goals_completed,
    }))
  }
}
