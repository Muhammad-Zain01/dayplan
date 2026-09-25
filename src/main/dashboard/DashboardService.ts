import type { DashboardMetrics, TodoistTask } from '../../shared/domain'
import type { TaskApplicationService } from '../tasks/TaskApplicationService'

export class DashboardService {
  constructor(
    private readonly taskService: TaskApplicationService,
    private readonly clock: () => Date = () => new Date(),
  ) {}

  async getMetrics(workspaceId: string): Promise<DashboardMetrics> {
    const now = this.clock()
    const today = this.localDateKey(now)
    let start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 89)
    const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
    const maximumEnd = new Date(start.getFullYear(), start.getMonth() + 3, start.getDate(), start.getHours(), start.getMinutes(), start.getSeconds(), start.getMilliseconds())
    if (end > maximumEnd) start = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 1)
    const historyDays = (Date.UTC(end.getFullYear(), end.getMonth(), end.getDate()) - Date.UTC(start.getFullYear(), start.getMonth(), start.getDate())) / 86_400_000
    const [tasks, completed, projects] = await Promise.all([
      this.taskService.listTasks(workspaceId, { limit: 5000 }),
      this.taskService.listCompletedTasks(workspaceId, start.toISOString(), end.toISOString()),
      this.taskService.listProjects(workspaceId),
    ])
    const overdueTasks = tasks.filter((task) => task.due?.date && task.due.date < today)
    const dueToday = tasks.filter((task) => task.due?.date === today).length
    const recentCompletions = this.recentCompletionCounts(completed, start, historyDays)
    const completionsByWeekday = Array.from({ length: 7 }, (_, weekday) => ({ weekday, total: 0, days: 0 }))
    for (const entry of recentCompletions) {
      const weekday = new Date(`${entry.date}T12:00:00`).getDay()
      const item = completionsByWeekday[weekday]
      if (item) {
        item.total += entry.count
        item.days += 1
      }
    }
    const projectNames = new Map(projects.map((project) => [project.id, project.name]))
    const priorityCounts = new Map<number, number>([1, 2, 3, 4].map((priority) => [priority, 0]))
    const projectCounts = new Map<string, { projectId: string | null; name: string; count: number }>()
    for (const task of tasks) {
      priorityCounts.set(task.priority, (priorityCounts.get(task.priority) ?? 0) + 1)
      const projectId = task.project_id
      const name = projectId ? projectNames.get(projectId) ?? 'Other project' : 'Inbox'
      const key = projectId ?? 'inbox'
      const current = projectCounts.get(key)
      projectCounts.set(key, { projectId, name, count: (current?.count ?? 0) + 1 })
    }
    return {
      openTasks: tasks.length,
      dueToday,
      overdue: overdueTasks.length,
      completedToday: completed.filter((task) => this.localDateKey(new Date(task.completed_at ?? '')) === today).length,
      upcoming: tasks
        .filter((task) => task.due?.date && task.due.date >= today)
        .sort((left, right) => (left.due?.date ?? '').localeCompare(right.due?.date ?? ''))
        .slice(0, 5),
      recentCompletions,
      completionsByWeekday,
      activeTasksByPriority: [...priorityCounts].map(([priority, count]) => ({ priority, count })),
      activeTasksByProject: [...projectCounts.values()].sort((left, right) => right.count - left.count).slice(0, 6),
      refreshedAt: now.toISOString(),
    }
  }

  private recentCompletionCounts(tasks: TodoistTask[], start: Date, days: number): Array<{ date: string; count: number }> {
    const counts = new Map<string, number>()
    for (let offset = 0; offset < days; offset += 1) {
      const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + offset)
      counts.set(this.localDateKey(date), 0)
    }
    for (const task of tasks) {
      if (!task.completed_at) continue
      const date = this.localDateKey(new Date(task.completed_at))
      if (counts.has(date)) counts.set(date, (counts.get(date) ?? 0) + 1)
    }
    return [...counts].map(([date, count]) => ({ date, count }))
  }

  private localDateKey(date: Date): string {
    if (Number.isNaN(date.getTime())) return ''
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
  }
}
