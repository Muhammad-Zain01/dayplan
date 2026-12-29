import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { localDateKey } from '../../shared/period'
import { FocusDashboardService } from '../focus/FocusDashboardService'
import { FocusSessionRepository } from '../focus/FocusSessionRepository'
import { ReadSourceSelector } from '../sources/ReadSourceSelector'
import { TestDatabase, WORKSPACE_ID, OTHER_WORKSPACE_ID } from '../testing/testDatabase'
import { FocusCalendarService } from './FocusCalendarService'

const NOW = new Date(2026, 11, 18, 15, 0)
let testDatabase: TestDatabase
let repository: FocusSessionRepository
let service: FocusCalendarService

beforeEach(() => {
  testDatabase = new TestDatabase()
  repository = new FocusSessionRepository(testDatabase.database)
  service = new FocusCalendarService(new ReadSourceSelector({ focus: repository } as never), { assertUsableWorkspace: vi.fn() } as never, () => NOW)
})
afterEach(() => testDatabase.cleanUp())

const at = (day: number, hour: number, minute = 0): Date => new Date(2026, 11, day, hour, minute)
const range = (fromDay: number, toDay: number) => ({ from: at(fromDay, 0).toISOString(), to: at(toDay, 0).toISOString() })

describe('FocusCalendarService', () => {
  it('renames matching activities only in their workspace and queues each edit', async () => {
    const ids = [WORKSPACE_ID, WORKSPACE_ID, OTHER_WORKSPACE_ID].map((workspace, i) => {
      const session = repository.createSession(workspace, 'focus', 300, at(17, i), 'Draft', 'task1')
      repository.completeSession(session.id, at(17, i, 5))
      return session.id
    })
    const first = ids[0] ?? ''
    expect(() => repository.editActivity(OTHER_WORKSPACE_ID, first, 'Wrong', false, NOW)).toThrow()
    const before = testDatabase.database.prepare('SELECT value FROM sync_sequence').pluck().get() as number
    repository.editActivity(WORKSPACE_ID, first, 'Review', true, NOW)
    expect(testDatabase.database.prepare('SELECT value FROM sync_sequence').pluck().get()).toBe(before + 2)
    expect(repository.recentActivities(WORKSPACE_ID)).toEqual(['Review'])
    expect(repository.recentActivities(OTHER_WORKSPACE_ID)).toEqual(['Draft'])
    const result = await service.getActivityRange(WORKSPACE_ID, range(1,19))
    expect(result.blocks).toHaveLength(2)
    expect(result.blocks[0]).toMatchObject({ activity: 'Review', taskId: 'task1', session: { seconds: 300 } })
    const dashboard = new FocusDashboardService(new ReadSourceSelector({focus:repository} as never),()=>NOW)
    expect((await dashboard.getMetrics(WORKSPACE_ID,7)).activities).toEqual([{activity:'Review',seconds:600,sessions:2}])
    await expect(service.getActivityRange(WORKSPACE_ID,range(1,734))).rejects.toThrow('732 days')
  })

  it('shows a 25-minute session paused once as two blocks with a gap', async () => {
    const session = repository.createSession(WORKSPACE_ID, 'focus', 25 * 60, at(17, 9))
    repository.pauseSession(session.id, at(17, 9, 10))
    repository.resumeSession(session.id, at(17, 9, 20))
    repository.completeSession(session.id, at(17, 9, 35))

    const result = await service.getCalendarRange(WORKSPACE_ID, range(17, 18))
    expect(result.blocks.map(({ date, start, end, kind, sessionStatus, open }) => ({ date, start, end, kind, sessionStatus, open }))).toEqual([
      { date: '2026-12-17', start: at(17, 9).toISOString(), end: at(17, 9, 10).toISOString(), kind: 'focus', sessionStatus: 'completed', open: false },
      { date: '2026-12-17', start: at(17, 9, 20).toISOString(), end: at(17, 9, 35).toISOString(), kind: 'focus', sessionStatus: 'completed', open: false },
    ])
    expect(result.days).toEqual([{ date: '2026-12-17', focusSeconds: 25 * 60, breakSeconds: 0, sessionCount: 1 }])
  })

  it('splits a session from 23:30 to 00:20 across both days', async () => {
    const session = repository.createSession(WORKSPACE_ID, 'focus', 60 * 60, at(16, 23, 30))
    repository.endSessionEarly(session.id, at(17, 0, 20))

    const result = await service.getCalendarRange(WORKSPACE_ID, range(16, 18))
    expect(result.days.map((day) => [day.date, day.focusSeconds, day.sessionCount])).toEqual([['2026-12-16', 30 * 60, 1], ['2026-12-17', 20 * 60, 1]])
    expect(result.blocks.map((block) => [block.date, block.start, block.end])).toEqual([
      ['2026-12-16', at(16, 23, 30).toISOString(), at(17, 0).toISOString()],
      ['2026-12-17', at(17, 0).toISOString(), at(17, 0, 20).toISOString()],
    ])
    expect((await service.getCalendarRange(WORKSPACE_ID, range(17, 18))).days[0]?.focusSeconds).toBe(20 * 60)
  })

  it('grows a running block until now and returns empty future days', async () => {
    repository.createSession(WORKSPACE_ID, 'focus', 60 * 60, at(18, 14, 30))
    const result = await service.getCalendarRange(WORKSPACE_ID, range(18, 20))
    expect(result.blocks).toHaveLength(1)
    expect(result.blocks[0]).toMatchObject({ open: true, sessionStatus: 'running', end: NOW.toISOString() })
    expect(result.days.map((day) => day.focusSeconds)).toEqual([30 * 60, 0])
  })

  it('shows breaks as blocks but keeps them out of focus time, and separates workspaces', async () => {
    const rest = repository.createSession(WORKSPACE_ID, 'break', 10 * 60, at(17, 10))
    repository.completeSession(rest.id, at(17, 10, 10))
    const other = repository.createSession(OTHER_WORKSPACE_ID, 'focus', 10 * 60, at(17, 11))
    repository.completeSession(other.id, at(17, 11, 10))

    const result = await service.getCalendarRange(WORKSPACE_ID, range(17, 18))
    expect(result.blocks.map((block) => block.kind)).toEqual(['break'])
    expect(result.days[0]).toEqual({ date: '2026-12-17', focusSeconds: 0, breakSeconds: 600, sessionCount: 0 })
    expect(result.totals).toEqual({ focusSeconds: 0, activeDays: 0, bestDay: null })
  })

  it('matches Analytics for each of the last 90 days', async () => {
    for (let offset = 0; offset < 90; offset += 1) {
      const start = new Date(2026, 11, 18 - offset, offset % 24, (offset * 7) % 60, offset % 60)
      const session = repository.createSession(WORKSPACE_ID, offset % 9 === 0 ? 'break' : 'focus', 4 * 3600, start)
      const end = new Date(start.getTime() + (offset % 5 + 1) * 1_234_567)
      repository.endSessionEarly(session.id, end > NOW ? new Date(Math.max(start.getTime(), NOW.getTime())) : end)
    }
    const analytics = await new FocusDashboardService(new ReadSourceSelector({ focus: repository } as never), () => NOW).getMetrics(WORKSPACE_ID, 90)
    const calendarDays = new Map<string, number>()
    for (const offset of [89, 59, 29]) {
      const from = new Date(2026, 11, 18 - offset)
      const to = new Date(2026, 11, 18 - offset + 30)
      const calendar = await service.getCalendarRange(WORKSPACE_ID, { from: from.toISOString(), to: to.toISOString() })
      for (const day of calendar.days) calendarDays.set(day.date, day.focusSeconds)
    }
    expect(calendarDays.size).toBe(90)
    expect(analytics.recentFocusTime.some((day) => day.seconds > 0)).toBe(true)
    for (const day of analytics.recentFocusTime) expect([day.date, calendarDays.get(day.date)]).toEqual([day.date, day.seconds])
  })

  it('accepts 43 days and rejects longer, reversed, or malformed ranges', async () => {
    const from = new Date(2026, 10, 1)
    const longest = await service.getCalendarRange(WORKSPACE_ID, { from: from.toISOString(), to: new Date(2026, 10, 44).toISOString() })
    expect(longest.days).toHaveLength(43)
    expect(longest.days.at(-1)?.date).toBe(localDateKey(new Date(2026, 10, 43)))
    await expect(service.getCalendarRange(WORKSPACE_ID, { from: from.toISOString(), to: new Date(2026, 10, 45).toISOString() })).rejects.toThrow('43 days or less')
    await expect(service.getCalendarRange(WORKSPACE_ID, { from: from.toISOString(), to: new Date(9000, 1, 1).toISOString() })).rejects.toThrow('43 days or less')
    await expect(service.getCalendarRange(WORKSPACE_ID, range(18, 17))).rejects.toThrow('before the end date')
    await expect(service.getCalendarRange(WORKSPACE_ID, { from: 'yesterday', to: 'today' })).rejects.toThrow('valid start date')
  })
})
