import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { DatabaseService } from '../database/DatabaseService'
import { DatabaseMigrator } from '../database/DatabaseMigrator'
import { FocusSessionRepository } from './FocusSessionRepository'

const WORKSPACE_ID = '00000000-0000-4000-8000-000000000001'

describe('FocusSessionRepository', () => {
  let directory: string | null = null
  let database: DatabaseService | null = null

  afterEach(() => {
    database?.close()
    database = null
    if (directory) rmSync(directory, { recursive: true, force: true })
    directory = null
  })

  it('stores only active focus time across pauses and resumes', () => {
    const repository = createRepository()
    const start = new Date(2026, 5, 4, 9, 0, 0)
    const session = repository.createSession(WORKSPACE_ID, 'focus', 30 * 60, start)
    repository.pauseSession(session.id, new Date(start.getTime() + 60_000))
    repository.resumeSession(session.id, new Date(start.getTime() + 30 * 60_000))
    repository.endSessionEarly(session.id, new Date(start.getTime() + 30 * 60_000 + 30_000))

    const metrics = repository.getDashboardMetrics(WORKSPACE_ID, 7, new Date(start.getTime() + 31 * 60_000))
    expect(metrics.todaySeconds).toBe(90)
    expect(metrics.todayCompletedSessions).toBe(0)
  })

  it('returns a complete 90-day focus range including zero-value days', () => {
    const repository = createRepository()
    const today = new Date(2026, 5, 4, 12, 0, 0)
    const metrics = repository.getDashboardMetrics(WORKSPACE_ID, 90, today)

    expect(metrics.recentFocusTime).toHaveLength(90)
    expect(metrics.recentFocusTime[0]?.date).toBe(localDateKey(new Date(2026, 2, 7)))
    expect(metrics.recentFocusTime.every((entry) => entry.seconds === 0)).toBe(true)
  })

  it('recovers a crashed timer as paused and excludes unrecorded process downtime', () => {
    const repository = createRepository()
    const start = new Date(2026, 5, 4, 9, 0, 0)
    const session = repository.createSession(WORKSPACE_ID, 'focus', 30 * 60, start)
    repository.heartbeat(session.id, new Date(start.getTime() + 20_000))

    const recovery = repository.recoverInterruptedSession(new Date(start.getTime() + 30 * 60_000))
    expect(recovery.completedDuringDowntime).toBe(false)
    expect(recovery.session?.status).toBe('paused')
    expect(recovery.session?.actualSeconds).toBe(20)
  })

  it('leaves a session running when another Dayplan process has a fresh heartbeat', () => {
    const repository = createRepository()
    const start = new Date(2026, 5, 4, 9, 0, 0)
    const session = repository.createSession(WORKSPACE_ID, 'focus', 30 * 60, start)
    repository.heartbeat(session.id, new Date(start.getTime() + 20_000))

    const recovery = repository.recoverInterruptedSession(new Date(start.getTime() + 25_000))
    expect(recovery.session?.status).toBe('running')
    expect(recovery.session?.activeIntervalStartedAt).toBe(start.toISOString())
    expect(recovery.completedDuringDowntime).toBe(false)
  })

  it('completes concurrent expiration checks only once', () => {
    const repository = createRepository()
    const start = new Date(2026, 5, 4, 9, 0, 0)
    const session = repository.createSession(WORKSPACE_ID, 'focus', 60, start)
    const due = new Date(start.getTime() + 60_000)

    expect(repository.completeSessionIfActive(session.id, due).completedNow).toBe(true)
    expect(repository.completeSessionIfActive(session.id, due).completedNow).toBe(false)
  })

  it('splits a focus interval that crosses local midnight across both days', () => {
    const repository = createRepository()
    const start = new Date(2026, 5, 4, 23, 59, 30)
    const end = new Date(2026, 5, 5, 0, 0, 30)
    const session = repository.createSession(WORKSPACE_ID, 'focus', 2 * 60, start)
    repository.endSessionEarly(session.id, end)

    const totals = repository.getDashboardMetrics(WORKSPACE_ID, 7, end).recentFocusTime
    const yesterday = totals.find((entry) => entry.date === localDateKey(start))
    const today = totals.find((entry) => entry.date === localDateKey(end))
    expect(yesterday?.seconds).toBe(30)
    expect(today?.seconds).toBe(30)
  })

  it('keeps break sessions out of focus totals', () => {
    const repository = createRepository()
    const start = new Date(2026, 5, 4, 11, 0, 0)
    const session = repository.createSession(WORKSPACE_ID, 'break', 5 * 60, start)
    repository.completeSession(session.id, new Date(start.getTime() + 5 * 60_000))

    expect(repository.getDashboardMetrics(WORKSPACE_ID, 7, new Date(start.getTime() + 6 * 60_000)).todaySeconds).toBe(0)
  })

  it('splits today focus into local hourly buckets and excludes breaks', () => {
    const repository = createRepository()
    const start = new Date(2026, 5, 4, 9, 45, 0)
    const focus = repository.createSession(WORKSPACE_ID, 'focus', 30 * 60, start)
    repository.endSessionEarly(focus.id, new Date(2026, 5, 4, 10, 15, 0))
    const breakSession = repository.createSession(WORKSPACE_ID, 'break', 15 * 60, new Date(2026, 5, 4, 10, 30, 0))
    repository.completeSession(breakSession.id, new Date(2026, 5, 4, 10, 45, 0))

    const hourly = repository.getDashboardMetrics(WORKSPACE_ID, 7, new Date(2026, 5, 4, 11, 0, 0)).hourlyFocusTime
    expect(hourly).toHaveLength(24)
    expect(hourly[9]?.seconds).toBe(15 * 60)
    expect(hourly[10]?.seconds).toBe(15 * 60)
    expect(hourly.reduce((sum, entry) => sum + entry.seconds, 0)).toBe(30 * 60)
  })

  it('records a change time for every state change but not for heartbeats', () => {
    const repository = createRepository()
    const at = (seconds: number): Date => new Date(new Date(2026, 5, 4, 9, 0, 0).getTime() + seconds * 1000)
    const session = repository.createSession(WORKSPACE_ID, 'focus', 30 * 60, at(0))
    expect(session.updatedAt).toBe(at(0).toISOString())
    repository.heartbeat(session.id, at(10))
    expect(repository.getActiveSession()?.updatedAt).toBe(at(0).toISOString())
    expect(repository.pauseSession(session.id, at(20)).updatedAt).toBe(at(20).toISOString())
    expect(repository.resumeSession(session.id, at(30)).updatedAt).toBe(at(30).toISOString())
    expect(repository.updateTargetSeconds(session.id, 3600, at(40)).updatedAt).toBe(at(40).toISOString())
    expect(repository.endSessionEarly(session.id, at(50)).updatedAt).toBe(at(50).toISOString())
    const intervals = database!.database.prepare('SELECT updated_at FROM focus_intervals ORDER BY started_at').all()
    expect(intervals).toEqual([{ updated_at: at(20).toISOString() }, { updated_at: at(50).toISOString() }])
  })

  it('moves the change time forward even if the clock was set back', () => {
    const repository = createRepository()
    const start = new Date(2026, 5, 4, 9, 0, 0)
    const session = repository.createSession(WORKSPACE_ID, 'focus', 30 * 60, start)
    const paused = repository.pauseSession(session.id, new Date(start.getTime() - 60_000))
    expect(paused.updatedAt > session.updatedAt).toBe(true)
  })

  it('stamps a recovered session with the recovery time', () => {
    const repository = createRepository()
    const start = new Date(2026, 5, 4, 9, 0, 0)
    const session = repository.createSession(WORKSPACE_ID, 'focus', 30 * 60, start)
    repository.heartbeat(session.id, new Date(start.getTime() + 20_000))
    const now = new Date(start.getTime() + 3_600_000)
    expect(repository.recoverInterruptedSession(now).session?.updatedAt).toBe(now.toISOString())
  })

  it('lists pause gaps, breaks, and open intervals in a range and leaves out deleted sessions', () => {
    const repository = createRepository()
    const day = (hour: number, minute = 0): Date => new Date(2026, 5, 4, hour, minute)
    const paused = repository.createSession(WORKSPACE_ID, 'focus', 60 * 60, day(9))
    repository.pauseSession(paused.id, day(9, 10))
    repository.resumeSession(paused.id, day(9, 20))
    repository.endSessionEarly(paused.id, day(9, 35))
    const rest = repository.createSession(WORKSPACE_ID, 'break', 5 * 60, day(10))
    repository.completeSession(rest.id, day(10, 5))
    const removed = repository.createSession(WORKSPACE_ID, 'focus', 60 * 60, day(11))
    repository.endSessionEarly(removed.id, day(11, 30))
    database!.database.prepare('UPDATE focus_sessions SET deleted_at = ? WHERE id = ?').run(day(12).toISOString(), removed.id)
    repository.createSession(WORKSPACE_ID, 'focus', 60 * 60, day(13))

    const intervals = repository.listIntervals(WORKSPACE_ID, day(0), new Date(2026, 5, 5))
    expect(intervals.map(({ kind, sessionStatus, startedAt, endedAt }) => [kind, sessionStatus, startedAt, endedAt])).toEqual([
      ['focus', 'ended_early', day(9).toISOString(), day(9, 10).toISOString()],
      ['focus', 'ended_early', day(9, 20).toISOString(), day(9, 35).toISOString()],
      ['break', 'completed', day(10).toISOString(), day(10, 5).toISOString()],
      ['focus', 'running', day(13).toISOString(), null],
    ])
    expect(repository.listIntervals(WORKSPACE_ID, new Date(2026, 5, 3), day(0))).toEqual([])
  })

  function createRepository(): FocusSessionRepository {
    directory = mkdtempSync(join(tmpdir(), 'dayplan-focus-test-'))
    database = new DatabaseService(directory)
    new DatabaseMigrator(database).migrate()
    database.database.prepare(`
      INSERT INTO workspaces (id, name, created_at, updated_at, onboarding_completed_at)
      VALUES (?, 'Test workspace', ?, ?, ?)
    `).run(WORKSPACE_ID, new Date().toISOString(), new Date().toISOString(), new Date().toISOString())
    return new FocusSessionRepository(database.database)
  }

  function localDateKey(date: Date): string {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
  }
})
