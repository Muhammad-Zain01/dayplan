import type { FocusSessionKind, FocusSessionStatus } from '../../shared/domain'
import type { FocusIntervalRecord } from '../../shared/focusAggregation'

export interface FocusIntervalRow {
  open_start?: string | null
  session_start: string
  session_end: string | null
  actual_seconds: number
  target_seconds: number
  activity: string | null
  task_id: string | null
  id: string
  session_id: string
  kind: FocusSessionKind
  status: FocusSessionStatus
  started_at: string
  ended_at: string | null
}

export function toFocusInterval(row: FocusIntervalRow): FocusIntervalRecord {
  return {
    id: row.id,
    sessionId: row.session_id,
    kind: row.kind,
    sessionStatus: row.status,
    startedAt: row.started_at,
    endedAt: row.ended_at,
    session: {
      startedAt: row.session_start,
      endedAt: row.session_end,
      seconds: row.actual_seconds,
      target: row.target_seconds,
    },
    ...(row.open_start && { openStart: row.open_start }),
    ...(row.activity && { activity: row.activity }),
    ...(row.task_id && { taskId: row.task_id }),
  }
}
