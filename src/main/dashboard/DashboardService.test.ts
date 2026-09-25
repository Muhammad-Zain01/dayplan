import { afterEach, describe, expect, it, vi } from 'vitest'
import { DashboardService } from './DashboardService'
import type { TodoistTask } from '../../shared/domain'

const WORKSPACE_ID = '00000000-0000-4000-8000-000000000001'

describe('DashboardService', () => {
  afterEach(() => vi.useRealTimers())

  it('calculates dashboard metrics and 90-day completion history from Todoist data', async () => {
    vi.useFakeTimers()
    const now = new Date()
    vi.setSystemTime(now)
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
    const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1).toISOString().slice(0, 10)
    const tasks: TodoistTask[] = [
      { id: 'today', content: 'Today', description: '', project_id: null, labels: [], priority: 4, due: { date: today } },
      { id: 'late', content: 'Late', description: '', project_id: null, labels: [], priority: 3, due: { date: yesterday } },
      { id: 'open', content: 'Open', description: '', project_id: 'project-1', labels: [], priority: 1, due: null },
    ]
    const completed: TodoistTask[] = [{ ...tasks[0]!, id: 'done', completed_at: now.toISOString() }]
    const taskService = {
      listTasks: vi.fn(async () => tasks),
      listCompletedTasks: vi.fn(async () => completed),
      listProjects: vi.fn(async () => [{ id: 'project-1', name: 'Work', is_inbox_project: false }]),
    }
    const dashboard = new DashboardService(taskService as never)

    const result = await dashboard.getMetrics(WORKSPACE_ID)

    expect(result.openTasks).toBe(3)
    expect(result.dueToday).toBe(1)
    expect(result.overdue).toBe(1)
    expect(result.completedToday).toBe(1)
    let expectedStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 89)
    const expectedEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
    const maximumEnd = new Date(expectedStart.getFullYear(), expectedStart.getMonth() + 3, expectedStart.getDate())
    if (expectedEnd > maximumEnd) expectedStart = new Date(expectedStart.getFullYear(), expectedStart.getMonth(), expectedStart.getDate() + 1)
    expect(taskService.listCompletedTasks).toHaveBeenCalledWith(WORKSPACE_ID, expectedStart.toISOString(), expectedEnd.toISOString())
    expect(result.recentCompletions).toHaveLength((Date.UTC(expectedEnd.getFullYear(), expectedEnd.getMonth(), expectedEnd.getDate()) - Date.UTC(expectedStart.getFullYear(), expectedStart.getMonth(), expectedStart.getDate())) / 86_400_000)
    expect(result.recentCompletions.reduce((sum, entry) => sum + entry.count, 0)).toBe(1)
    expect(result.completionsByWeekday.reduce((sum, entry) => sum + entry.total, 0)).toBe(1)
    expect(result.completionsByWeekday.reduce((sum, entry) => sum + entry.days, 0)).toBe(result.recentCompletions.length)
    expect(result.activeTasksByPriority).toEqual([
      { priority: 1, count: 1 },
      { priority: 2, count: 0 },
      { priority: 3, count: 1 },
      { priority: 4, count: 1 },
    ])
    expect(result.activeTasksByProject).toEqual([
      { projectId: null, name: 'Inbox', count: 2 },
      { projectId: 'project-1', name: 'Work', count: 1 },
    ])
    expect(Number.isNaN(new Date(result.refreshedAt).getTime())).toBe(false)
  })

  it('keeps Todoist completion-history requests inside its three-calendar-month limit', async () => {
    const now = new Date(2026, 4, 10, 12)
    const taskService = {
      listTasks: vi.fn(async () => []),
      listCompletedTasks: vi.fn(async (_workspaceId: string, _since: string, _until: string) => []),
      listProjects: vi.fn(async () => []),
    }
    const result = await new DashboardService(taskService as never, () => now).getMetrics(WORKSPACE_ID)
    const [, since, until] = taskService.listCompletedTasks.mock.calls[0] ?? []
    const start = new Date(since ?? '')
    const end = new Date(until ?? '')
    const maximumEnd = new Date(start.getFullYear(), start.getMonth() + 3, start.getDate(), start.getHours(), start.getMinutes(), start.getSeconds(), start.getMilliseconds())

    expect(end.getTime()).toBeLessThanOrEqual(maximumEnd.getTime())
    expect(result.recentCompletions).toHaveLength(89)
  })
})
