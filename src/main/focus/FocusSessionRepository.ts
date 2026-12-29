import { toFocusInterval, type FocusIntervalRow } from './focusInterval'
import { randomUUID } from 'node:crypto'
import type Database from 'better-sqlite3'
import type { ActivityInfo, FocusDashboardMetrics, FocusSessionKind, FocusSessionStatus } from '../../shared/domain'
import { focusMetricsWindow, summarizeFocusMetrics, type FocusIntervalRecord } from '../../shared/focusAggregation'
import { nextUpdatedAt } from '../database/timestamps'

export interface FocusSessionRecord extends ActivityInfo {
  id: string
  workspaceId: string
  kind: FocusSessionKind
  status: FocusSessionStatus
  targetSeconds: number
  actualSeconds: number
  startedAt: string
  endedAt: string | null
  lastHeartbeatAt: string
  updatedAt: string
  activeIntervalStartedAt: string | null
}

export interface FocusSessionRecovery {
  session: FocusSessionRecord | null
  completedDuringDowntime: boolean
}

interface FocusSessionRow {
  activity: string | null
  task_id: string | null
  id: string
  workspace_id: string
  kind: FocusSessionKind
  status: FocusSessionStatus
  target_seconds: number
  actual_seconds: number
  started_at: string
  ended_at: string | null
  last_heartbeat_at: string
  updated_at: string | null
  active_interval_started_at: string | null
}

export class FocusSessionRepository {
  constructor(private readonly database: Database.Database) {}

  createSession(workspaceId: string, kind: FocusSessionKind, targetSeconds: number, startedAt: Date, activity = '', taskId?: string): FocusSessionRecord {
    if (!Number.isInteger(targetSeconds) || targetSeconds <= 0) throw new Error('Timer duration must be a positive number of seconds.')
    const id = randomUUID()
    const timestamp = startedAt.toISOString()
    const insert = this.database.transaction(() => {
      this.database.prepare(`
        INSERT INTO focus_sessions (id, workspace_id, kind, status, target_seconds, actual_seconds, started_at, last_heartbeat_at, created_at, updated_at, activity, task_id)
        VALUES (?, ?, ?, 'running', ?, 0, ?, ?, ?, ?, ?, ?)
      `).run(id, workspaceId, kind, targetSeconds, timestamp, timestamp, timestamp, timestamp, activity || null, taskId ?? null)
      this.database.prepare(`
        INSERT INTO focus_intervals (id, session_id, started_at, updated_at)
        VALUES (?, ?, ?, ?)
      `).run(randomUUID(), id, timestamp, timestamp)
    }).immediate
    insert()
    const session = this.getSession(id)
    if (!session) throw new Error('The focus session could not be created.')
    return session
  }

  recentActivities(workspaceId: string): string[] {
    return this.database.prepare<[string], { activity: string }>(`
      SELECT activity FROM focus_sessions WHERE workspace_id = ? AND kind = 'focus'
      AND deleted_at IS NULL AND activity IS NOT NULL GROUP BY activity ORDER BY MAX(created_at) DESC LIMIT 200
    `).all(workspaceId).map(row => row.activity)
  }

  editActivity(workspaceId: string, sessionId: string, activity: string, allMatching: boolean, now: Date): void {
    this.database.transaction(() => {
      const session = this.getSession(sessionId)
      if (!session || session.workspaceId !== workspaceId || session.kind !== 'focus') throw new Error('Focus session unavailable.')
      if (allMatching && (!session.activity || !activity)) throw new Error('Choose a named activity to rename.')
      const rows = allMatching
        ? this.database.prepare<[string, string], { id: string; updatedAt: string }>(
          "SELECT id, updated_at AS updatedAt FROM focus_sessions WHERE workspace_id = ? AND activity = ? AND kind = 'focus' AND deleted_at IS NULL"
        ).all(workspaceId, session.activity ?? '')
        : [session]
      const update = this.database.prepare('UPDATE focus_sessions SET activity = ?, updated_at = ? WHERE id = ? AND workspace_id = ? AND deleted_at IS NULL')
      for (const row of rows) update.run(activity || null, nextUpdatedAt(row.updatedAt, now), row.id, workspaceId)
    }).immediate()
  }

  getActiveSession(): FocusSessionRecord | null {
    const row = this.database.prepare(`
      SELECT s.id, s.activity, s.task_id, s.workspace_id, s.kind, s.status, s.target_seconds, s.actual_seconds, s.started_at, s.ended_at,
        s.last_heartbeat_at, s.updated_at,
        (SELECT i.started_at FROM focus_intervals i WHERE i.session_id = s.id AND i.ended_at IS NULL LIMIT 1) AS active_interval_started_at
      FROM focus_sessions s WHERE s.status IN ('running', 'paused') AND s.deleted_at IS NULL LIMIT 1
    `).get() as FocusSessionRow | undefined
    return row ? this.toSession(row) : null
  }

  getLatestSession(workspaceId?: string): FocusSessionRecord | null {
    const row = this.database.prepare(`
      SELECT s.id, s.activity, s.task_id, s.workspace_id, s.kind, s.status, s.target_seconds, s.actual_seconds, s.started_at, s.ended_at,
        s.last_heartbeat_at, s.updated_at, NULL AS active_interval_started_at
      FROM focus_sessions s WHERE s.deleted_at IS NULL ${workspaceId ? 'AND s.workspace_id = ?' : ''} ORDER BY s.created_at DESC LIMIT 1
    `).get(...(workspaceId ? [workspaceId] : [])) as FocusSessionRow | undefined
    return row ? this.toSession(row) : null
  }

  pauseSession(sessionId: string, at: Date): FocusSessionRecord {
    return this.closeActiveInterval(sessionId, at, 'paused')
  }

  resumeSession(sessionId: string, at: Date): FocusSessionRecord {
    const timestamp = at.toISOString()
    const resume = this.database.transaction(() => {
      const session = this.getSession(sessionId)
      if (!session || session.status !== 'paused') throw new Error('Only a paused timer can be resumed.')
      this.database.prepare(`
        UPDATE focus_sessions SET status = 'running', last_heartbeat_at = ?, updated_at = ? WHERE id = ? AND status = 'paused'
      `).run(timestamp, nextUpdatedAt(session.updatedAt, at), sessionId)
      this.database.prepare('INSERT INTO focus_intervals (id, session_id, started_at, updated_at) VALUES (?, ?, ?, ?)')
        .run(randomUUID(), sessionId, timestamp, timestamp)
    }).immediate
    resume()
    const session = this.getSession(sessionId)
    if (!session) throw new Error('The focus session could not be resumed.')
    return session
  }

  updateTargetSeconds(sessionId: string, targetSeconds: number, at: Date = new Date()): FocusSessionRecord {
    if (!Number.isInteger(targetSeconds) || targetSeconds <= 0) throw new Error('Timer duration must be a positive number of seconds.')
    const update = this.database.transaction(() => {
      const session = this.getSession(sessionId)
      if (!session || (session.status !== 'running' && session.status !== 'paused')) {
        throw new Error('Only an active timer can have its time changed.')
      }
      if (targetSeconds <= session.actualSeconds) throw new Error('The new timer duration must be longer than the time already recorded.')
      this.database.prepare(`
        UPDATE focus_sessions SET target_seconds = ?, updated_at = ? WHERE id = ? AND status IN ('running', 'paused')
      `).run(targetSeconds, nextUpdatedAt(session.updatedAt, at), sessionId)
    }).immediate
    update()
    const session = this.getSession(sessionId)
    if (!session) throw new Error('The timer duration could not be changed.')
    return session
  }

  completeSession(sessionId: string, at: Date): FocusSessionRecord {
    const result = this.completeSessionIfActive(sessionId, at)
    return result.session
  }

  /** `recordedAt` is when the change is saved; it differs from `at` when a finished timer is recovered later. */
  completeSessionIfActive(sessionId: string, at: Date, recordedAt: Date = at): { session: FocusSessionRecord; completedNow: boolean } {
    const complete = this.database.transaction(() => {
      const session = this.getSession(sessionId)
      if (!session) throw new Error('The timer session no longer exists.')
      if (session.status === 'completed') return false
      if (session.status !== 'running' && session.status !== 'paused') throw new Error('The timer is no longer active.')
      const remainingSeconds = Math.max(0, session.targetSeconds - session.actualSeconds)
      let endedAt = at
      if (session.status === 'running' && session.activeIntervalStartedAt) {
        const intervalStart = new Date(session.activeIntervalStartedAt)
        endedAt = new Date(Math.min(at.getTime(), intervalStart.getTime() + remainingSeconds * 1000))
        this.database.prepare(`
          UPDATE focus_intervals SET ended_at = ?, actual_seconds = ?, updated_at = ?
          WHERE session_id = ? AND ended_at IS NULL
        `).run(endedAt.toISOString(), remainingSeconds, nextUpdatedAt(session.activeIntervalStartedAt, recordedAt), sessionId)
      }
      this.database.prepare(`
        UPDATE focus_sessions SET status = 'completed', actual_seconds = target_seconds, ended_at = ?, last_heartbeat_at = ?, updated_at = ?
        WHERE id = ?
      `).run(endedAt.toISOString(), endedAt.toISOString(), nextUpdatedAt(session.updatedAt, recordedAt), sessionId)
      return true
    }).immediate
    const completedNow = complete()
    const session = this.getSession(sessionId)
    if (!session) throw new Error('The focus session could not be completed.')
    return { session, completedNow }
  }

  endSessionEarly(sessionId: string, at: Date): FocusSessionRecord {
    return this.closeActiveInterval(sessionId, at, 'ended_early')
  }

  heartbeat(sessionId: string, at: Date): void {
    this.database.prepare(`
      UPDATE focus_sessions SET last_heartbeat_at = ? WHERE id = ? AND status = 'running'
    `).run(at.toISOString(), sessionId)
  }

  recoverInterruptedSession(now: Date, staleHeartbeatMs = 15_000): FocusSessionRecovery {
    const session = this.getActiveSession()
    if (!session || session.status !== 'running' || !session.activeIntervalStartedAt) {
      return { session, completedDuringDowntime: false }
    }
    if (now.getTime() - new Date(session.lastHeartbeatAt).getTime() < staleHeartbeatMs) {
      return { session, completedDuringDowntime: false }
    }

    const intervalStart = new Date(session.activeIntervalStartedAt)
    const lastHeartbeat = new Date(session.lastHeartbeatAt)
    const recoveredUntil = new Date(Math.min(now.getTime(), Math.max(intervalStart.getTime(), lastHeartbeat.getTime())))
    const intervalSeconds = Math.max(0, Math.floor((recoveredUntil.getTime() - intervalStart.getTime()) / 1000))
    const remainingSeconds = Math.max(0, session.targetSeconds - session.actualSeconds)

    if (intervalSeconds >= remainingSeconds) {
      const completionTime = new Date(intervalStart.getTime() + remainingSeconds * 1000)
      const completion = this.completeSessionIfActive(session.id, completionTime, now)
      return { session: completion.session, completedDuringDowntime: completion.completedNow }
    }

    const recovered = this.database.transaction(() => {
      this.database.prepare(`
        UPDATE focus_intervals SET ended_at = ?, actual_seconds = ?, updated_at = ?
        WHERE session_id = ? AND ended_at IS NULL
      `).run(recoveredUntil.toISOString(), intervalSeconds, nextUpdatedAt(session.activeIntervalStartedAt, now), session.id)
      this.database.prepare(`
        UPDATE focus_sessions SET status = 'paused', actual_seconds = actual_seconds + ?, updated_at = ? WHERE id = ? AND status = 'running'
      `).run(intervalSeconds, nextUpdatedAt(session.updatedAt, now), session.id)
    }).immediate
    recovered()
    return { session: this.getSession(session.id), completedDuringDowntime: false }
  }

  /** Intervals overlapping the range, with breaks included and deleted sessions left out. */
  listIntervals(workspaceId: string, rangeStart: Date, rangeEnd: Date): FocusIntervalRecord[] {
    const rows = this.database.prepare(`
      SELECT i.id, i.session_id, s.activity, s.task_id, s.kind, s.status, s.actual_seconds, s.target_seconds, s.started_at AS session_start, s.ended_at AS session_end, i.started_at, i.ended_at,
        CASE WHEN s.status = 'running' THEN (SELECT started_at FROM focus_intervals WHERE session_id = s.id AND ended_at IS NULL LIMIT 1) END AS open_start
      FROM focus_intervals i JOIN focus_sessions s ON s.id = i.session_id
      WHERE s.workspace_id = ? AND s.deleted_at IS NULL AND i.started_at < ? AND (i.ended_at IS NULL OR i.ended_at > ?)
      ORDER BY i.started_at
    `).all(workspaceId, rangeEnd.toISOString(), rangeStart.toISOString()) as FocusIntervalRow[]
    return rows.map(toFocusInterval)
  }

  countCompletedFocusSessions(workspaceId: string, rangeStart: Date, rangeEnd: Date): number {
    const row = this.database.prepare(`
      SELECT COUNT(*) AS count FROM focus_sessions
      WHERE workspace_id = ? AND kind = 'focus' AND status = 'completed' AND deleted_at IS NULL AND ended_at >= ? AND ended_at < ?
    `).get(workspaceId, rangeStart.toISOString(), rangeEnd.toISOString()) as { count: number }
    return row.count
  }

  getDashboardMetrics(workspaceId: string, days: 7 | 30 | 90, now: Date): FocusDashboardMetrics {
    const { firstDay, todayStart, tomorrowStart } = focusMetricsWindow(days, now)
    const focusIntervals = this.listIntervals(workspaceId, firstDay, tomorrowStart).filter((interval) => interval.kind === 'focus')
    return summarizeFocusMetrics(focusIntervals, this.countCompletedFocusSessions(workspaceId, todayStart, tomorrowStart), days, now)
  }

  private closeActiveInterval(sessionId: string, at: Date, nextStatus: 'paused' | 'ended_early'): FocusSessionRecord {
    const close = this.database.transaction(() => {
      const session = this.getSession(sessionId)
      if (!session || (session.status !== 'running' && !(nextStatus === 'ended_early' && session.status === 'paused'))) {
        throw new Error(nextStatus === 'paused' ? 'Only a running timer can be paused.' : 'Only an active timer can be ended.')
      }
      const updatedAt = nextUpdatedAt(session.updatedAt, at)
      if (session.status === 'paused') {
        this.database.prepare(`
          UPDATE focus_sessions SET status = 'ended_early', ended_at = ?, last_heartbeat_at = ?, updated_at = ? WHERE id = ?
        `).run(at.toISOString(), at.toISOString(), updatedAt, sessionId)
        return
      }
      if (!session.activeIntervalStartedAt) throw new Error('The running timer has no active interval.')
      const remainingSeconds = Math.max(0, session.targetSeconds - session.actualSeconds)
      const intervalStart = new Date(session.activeIntervalStartedAt)
      const elapsedSeconds = Math.min(remainingSeconds, Math.max(0, Math.floor((at.getTime() - intervalStart.getTime()) / 1000)))
      const endedAt = new Date(Math.min(at.getTime(), intervalStart.getTime() + elapsedSeconds * 1000))
      this.database.prepare(`
        UPDATE focus_intervals SET ended_at = ?, actual_seconds = ?, updated_at = ?
        WHERE session_id = ? AND ended_at IS NULL
      `).run(endedAt.toISOString(), elapsedSeconds, nextUpdatedAt(session.activeIntervalStartedAt, at), sessionId)
      this.database.prepare(`
        UPDATE focus_sessions SET status = ?, actual_seconds = actual_seconds + ?, ended_at = ?, last_heartbeat_at = ?, updated_at = ?
        WHERE id = ?
      `).run(nextStatus, elapsedSeconds, nextStatus === 'ended_early' ? endedAt.toISOString() : null, endedAt.toISOString(), updatedAt, sessionId)
    }).immediate
    close()
    const session = this.getSession(sessionId)
    if (!session) throw new Error('The focus session could not be updated.')
    return session
  }

  private getSession(sessionId: string): FocusSessionRecord | null {
    const row = this.database.prepare(`
      SELECT s.id, s.activity, s.task_id, s.workspace_id, s.kind, s.status, s.target_seconds, s.actual_seconds, s.started_at, s.ended_at,
        s.last_heartbeat_at, s.updated_at,
        (SELECT i.started_at FROM focus_intervals i WHERE i.session_id = s.id AND i.ended_at IS NULL LIMIT 1) AS active_interval_started_at
      FROM focus_sessions s WHERE s.id = ? AND s.deleted_at IS NULL
    `).get(sessionId) as FocusSessionRow | undefined
    return row ? this.toSession(row) : null
  }

  private toSession(row: FocusSessionRow): FocusSessionRecord {
    return {
      id: row.id,
      ...(row.activity && { activity: row.activity }),
      ...(row.task_id && { taskId: row.task_id }),
      workspaceId: row.workspace_id,
      kind: row.kind,
      status: row.status,
      targetSeconds: row.target_seconds,
      actualSeconds: row.actual_seconds,
      startedAt: row.started_at,
      endedAt: row.ended_at,
      lastHeartbeatAt: row.last_heartbeat_at,
      updatedAt: row.updated_at ?? row.last_heartbeat_at,
      activeIntervalStartedAt: row.active_interval_started_at,
    }
  }
}
