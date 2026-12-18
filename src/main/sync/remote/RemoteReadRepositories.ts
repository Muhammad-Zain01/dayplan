import * as z from 'zod/v4'
import type { GoalProgressEntry, PeriodReview, TaskTemplate } from '../../../shared/domain'
import type { FocusIntervalRecord } from '../../../shared/focusAggregation'
import { PeriodTypeSchema } from '../../../shared/goalSchemas'
import { isDateKey, type PeriodType } from '../../../shared/period'
import type { ReviewHistoryFilter } from '../../../shared/reviewSchemas'
import { TaskTemplateTasksSchema } from '../../../shared/taskTemplateSchemas'
import type { GoalRecord } from '../../goals/GoalRepository'
import type { DataReaders, FocusIntervalReader, GoalReader, ReviewReader, TemplateReader } from '../../sources/ReadSourceSelector'
import { RemoteError } from './RemoteError'
import type { SqlClient, SqlExecutor, SqlRow } from './SqlClient'

const READ_TIMEOUT_MS = 10_000

const Id = z.string().uuid()
const Instant = z.iso.datetime()
const DateKey = z.string().refine(isDateKey)
const WholeNumber = z.number().int().min(0)

const IntervalRow = z.object({
  id: Id, session_id: Id, kind: z.enum(['focus', 'break']), status: z.enum(['running', 'paused', 'completed', 'ended_early']), started_at: Instant, ended_at: Instant.nullable(),
})
const GoalRow = z.object({
  id: Id, workspace_id: Id, period_type: PeriodTypeSchema, period_start: DateKey, title: z.string().min(1).max(120), target_value: z.number().positive(), unit: z.string().min(1).max(24),
  priority: z.number().int().min(1).max(4), deadline: DateKey, status: z.enum(['active', 'completed', 'missed', 'dropped', 'carried']), completed_at: Instant.nullable(),
  parent_goal_id: Id.nullable(), carried_from_goal_id: Id.nullable(), reviewed_at: Instant.nullable(), created_at: Instant, updated_at: Instant,
  progress_value: z.number().min(0), parent_title: z.string().nullable(),
})
const ProgressRow = z.object({ id: Id, goal_id: Id, amount: z.number().positive(), note: z.string().nullable(), recorded_on: DateKey, created_at: Instant })
const ReviewRow = z.object({
  id: Id, period_type: PeriodTypeSchema, period_start: DateKey, period_end: DateKey, goals_total: WholeNumber, goals_completed: WholeNumber, completed_at: Instant,
})
const TemplateRow = z.object({ id: Id, name: z.string().min(1).max(80), tasks: TaskTemplateTasksSchema, created_at: Instant, updated_at: Instant })

/** Same text form the app stores locally. */
const instant = (column: string, name = column.split('.').at(-1)): string => `to_char(${column} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS ${name}`

const SELECT_GOALS = `
  SELECT g.id, g.workspace_id, g.period_type, g.period_start::text, g.title, g.target_value::float8, g.unit, g.priority, g.deadline::text, g.status,
    ${instant('g.completed_at')}, g.parent_goal_id, g.carried_from_goal_id, ${instant('g.reviewed_at')}, ${instant('g.created_at')}, ${instant('g.updated_at')},
    COALESCE((SELECT SUM(p.amount) FROM dayplan.goal_progress_entries p WHERE p.goal_id = g.id AND p.deleted_at IS NULL), 0)::float8 AS progress_value,
    (SELECT parent.title FROM dayplan.goals parent WHERE parent.id = g.parent_goal_id AND parent.deleted_at IS NULL) AS parent_title
  FROM dayplan.goals g WHERE g.workspace_id = $1 AND g.deleted_at IS NULL`

/** Runs read-only queries for one workspace and checks every row before the app uses it. */
class RemoteReader {
  constructor(
    private readonly getClient: () => SqlClient,
    private readonly onUnreadable: (count: number) => void,
  ) {}

  async rows<Schema extends z.ZodType>(schema: Schema, workspaceId: string, sql: string, params: readonly unknown[] = []): Promise<z.output<Schema>[]> {
    const found = await this.getClient().transaction(async (transaction) => {
      await this.assertBackedUp(transaction, workspaceId)
      return transaction.query<SqlRow>(sql, [workspaceId, ...params])
    }, { readOnly: true, statementTimeoutMs: READ_TIMEOUT_MS })
    const valid: z.output<Schema>[] = []
    for (const row of found) {
      const result = schema.safeParse(row)
      if (result.success) valid.push(result.data)
    }
    this.onUnreadable(found.length - valid.length)
    return valid
  }

  private async assertBackedUp(transaction: SqlExecutor, workspaceId: string): Promise<void> {
    const [schema] = await transaction.query<{ present: boolean }>("SELECT to_regclass('dayplan.workspaces') IS NOT NULL AS present")
    if (!schema?.present) throw new RemoteError('not_backed_up')
    const workspace = await transaction.query('SELECT 1 FROM dayplan.workspaces WHERE id = $1 AND deleted_at IS NULL', [workspaceId])
    if (workspace.length === 0) throw new RemoteError('not_backed_up')
  }
}

class RemoteFocusIntervalReader implements FocusIntervalReader {
  constructor(private readonly reader: RemoteReader) {}

  async listIntervals(workspaceId: string, rangeStart: Date, rangeEnd: Date): Promise<FocusIntervalRecord[]> {
    const rows = await this.reader.rows(IntervalRow, workspaceId, `
      SELECT i.id, i.session_id, s.kind, s.status, ${instant('i.started_at')}, ${instant('i.ended_at')}
      FROM dayplan.focus_intervals i JOIN dayplan.focus_sessions s ON s.id = i.session_id
      WHERE s.workspace_id = $1 AND s.deleted_at IS NULL AND i.deleted_at IS NULL AND i.started_at < $2::timestamptz AND (i.ended_at IS NULL OR i.ended_at > $3::timestamptz)
      ORDER BY i.started_at
    `, [rangeEnd.toISOString(), rangeStart.toISOString()])
    return rows.map((row) => ({ id: row.id, sessionId: row.session_id, kind: row.kind, sessionStatus: row.status, startedAt: row.started_at, endedAt: row.ended_at }))
  }

  async countCompletedFocusSessions(workspaceId: string, rangeStart: Date, rangeEnd: Date): Promise<number> {
    const [row] = await this.reader.rows(z.object({ count: WholeNumber }), workspaceId, `
      SELECT COUNT(*)::integer AS count FROM dayplan.focus_sessions
      WHERE workspace_id = $1 AND kind = 'focus' AND status = 'completed' AND deleted_at IS NULL AND ended_at >= $2::timestamptz AND ended_at < $3::timestamptz
    `, [rangeStart.toISOString(), rangeEnd.toISOString()])
    return row?.count ?? 0
  }
}

class RemoteGoalReader implements GoalReader {
  constructor(private readonly reader: RemoteReader) {}

  listByPeriod(workspaceId: string, periodType: PeriodType, periodStart: string): Promise<GoalRecord[]> {
    return this.goals(workspaceId, `${SELECT_GOALS} AND g.period_type = $2 AND g.period_start = $3::date`, [periodType, periodStart])
  }

  listByDeadline(workspaceId: string, from: string, to: string): Promise<GoalRecord[]> {
    return this.goals(workspaceId, `${SELECT_GOALS} AND g.deadline >= $2::date AND g.deadline < $3::date`, [from, to])
  }

  async listProgress(workspaceId: string, goalId: string): Promise<GoalProgressEntry[]> {
    const rows = await this.reader.rows(ProgressRow, workspaceId, `
      SELECT p.id, p.goal_id, p.amount::float8, p.note, p.recorded_on::text, ${instant('p.created_at')}
      FROM dayplan.goal_progress_entries p JOIN dayplan.goals g ON g.id = p.goal_id
      WHERE g.workspace_id = $1 AND g.deleted_at IS NULL AND p.goal_id = $2 AND p.deleted_at IS NULL
      ORDER BY p.recorded_on DESC, p.created_at DESC, p.id
    `, [goalId])
    return rows.map((row) => ({ id: row.id, goalId: row.goal_id, amount: row.amount, note: row.note, recordedOn: row.recorded_on, createdAt: row.created_at }))
  }

  private async goals(workspaceId: string, sql: string, params: readonly unknown[]): Promise<GoalRecord[]> {
    const rows = await this.reader.rows(GoalRow, workspaceId, sql, params)
    return rows.map((row) => ({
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
    }))
  }
}

class RemoteReviewReader implements ReviewReader {
  constructor(private readonly reader: RemoteReader) {}

  async listHistory(workspaceId: string, { periodType, from, to, limit }: ReviewHistoryFilter): Promise<PeriodReview[]> {
    const rows = await this.reader.rows(ReviewRow, workspaceId, `
      SELECT id, period_type, period_start::text, period_end::text, goals_total, goals_completed, ${instant('completed_at')}
      FROM dayplan.period_reviews
      WHERE workspace_id = $1 AND deleted_at IS NULL AND ($2::text IS NULL OR period_type = $2)
        AND ($3::date IS NULL OR period_end > $3) AND ($4::date IS NULL OR period_start < $4)
      ORDER BY dayplan.period_reviews.period_start DESC, period_type LIMIT $5
    `, [periodType ?? null, from ?? null, to ?? null, limit])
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
}

class RemoteTemplateReader implements TemplateReader {
  constructor(private readonly reader: RemoteReader) {}

  async list(workspaceId: string): Promise<TaskTemplate[]> {
    const rows = await this.reader.rows(TemplateRow, workspaceId, `
      SELECT t.id, t.name, t.tasks, ${instant('t.created_at')}, ${instant('t.updated_at')}
      FROM dayplan.task_templates t WHERE t.workspace_id = $1 AND t.deleted_at IS NULL ORDER BY t.updated_at DESC, lower(t.name)
    `)
    return rows.map((row) => ({ id: row.id, name: row.name, tasks: row.tasks, createdAt: row.created_at, updatedAt: row.updated_at }))
  }
}

/** Answers the same questions as the local repositories, but from the Supabase backup and without any way to write. */
export function createRemoteReaders(getClient: () => SqlClient, onUnreadable: (count: number) => void): DataReaders {
  const reader = new RemoteReader(getClient, onUnreadable)
  return {
    focus: new RemoteFocusIntervalReader(reader),
    goals: new RemoteGoalReader(reader),
    reviews: new RemoteReviewReader(reader),
    templates: new RemoteTemplateReader(reader),
  }
}
