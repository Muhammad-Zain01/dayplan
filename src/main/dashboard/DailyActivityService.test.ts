import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FocusCalendarService } from '../calendar/FocusCalendarService'
import { FocusSessionRepository } from '../focus/FocusSessionRepository'
import { ReadSourceSelector } from '../sources/ReadSourceSelector'
import { TaskApplicationService } from '../tasks/TaskApplicationService'
import { TestDatabase, WORKSPACE_ID } from '../testing/testDatabase'
import { DailyActivityService } from './DailyActivityService'

const NOW = new Date(2026, 11, 18, 15, 0)
let testDatabase: TestDatabase
let service: DailyActivityService
const listCompletedTasks = vi.fn(async (_workspaceId: string, _since: string, _until: string): Promise<unknown[]> => [])

beforeEach(() => {
  listCompletedTasks.mockReset().mockResolvedValue([])
  testDatabase = new TestDatabase()
  const sessions = new FocusSessionRepository(testDatabase.database)
  const session = sessions.createSession(WORKSPACE_ID, 'focus', 1800, new Date(2026, 11, 17, 9))
  sessions.completeSession(session.id, new Date(2026, 11, 17, 9, 30))
  const calendar = new FocusCalendarService(new ReadSourceSelector({ focus: sessions } as never), { assertUsableWorkspace: vi.fn() } as never, () => NOW)
  service = new DailyActivityService(new TaskApplicationService({ listCompletedTasks } as never), calendar, () => NOW)
})
afterEach(() => testDatabase.cleanUp())

describe('DailyActivityService', () => {
  it('counts tasks and focus per local day for the whole month', async () => {
    listCompletedTasks.mockResolvedValue([new Date(2026, 11, 17, 0, 5), new Date(2026, 11, 17, 23, 55), new Date(2026, 11, 18, 8)].map((at) => ({ completed_at: at.toISOString() })))
    const { days, tasksAvailable } = await service.getDailyActivity(WORKSPACE_ID, 'month')
    expect(tasksAvailable).toBe(true)
    expect(days).toHaveLength(31)
    expect(days.slice(15, 19)).toEqual([
      { date: '2026-12-16', focusSeconds: 0, completedTasks: 0 },
      { date: '2026-12-17', focusSeconds: 1800, completedTasks: 2 },
      { date: '2026-12-18', focusSeconds: 0, completedTasks: 1 },
      { date: '2026-12-19', focusSeconds: 0, completedTasks: 0 },
    ])
  })

  it('reads a year in connected requests that Todoist accepts', async () => {
    const { days } = await service.getDailyActivity(WORKSPACE_ID, 'year')
    expect(days[0]?.date).toBe('2025-12-15')
    expect(days.at(-1)?.date).toBe('2026-12-18')
    const requests = listCompletedTasks.mock.calls.map(([, since, until]) => ({ since, until }))
    expect(requests).toHaveLength(5)
    requests.slice(1).forEach((request, index) => expect(request.since).toBe(requests[index]!.until))
    expect(requests[0]!.since).toBe(new Date(2025, 11, 15).toISOString())
    expect(requests.at(-1)!.until).toBe(new Date(2026, 11, 19).toISOString())
  })

  it('still shows focus time when Todoist fails', async () => {
    listCompletedTasks.mockRejectedValue(new Error('offline'))
    const { days, tasksAvailable } = await service.getDailyActivity(WORKSPACE_ID, 'month')
    expect(tasksAvailable).toBe(false)
    expect(days[16]).toEqual({ date: '2026-12-17', focusSeconds: 1800, completedTasks: 0 })
  })
})
