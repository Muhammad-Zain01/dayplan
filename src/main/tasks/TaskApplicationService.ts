import type { TaskDraft, TaskPatch, TodoistLabel, TodoistProject, TodoistTask } from '../../shared/domain'
import type { TodoistApiClient } from '../integrations/todoist/TodoistApiClient'

export class TaskApplicationService {
  constructor(private readonly todoistApiClient: TodoistApiClient) {}

  listTasks(workspaceId: string, options: { limit?: number; project_id?: string } = {}): Promise<TodoistTask[]> {
    this.validateWorkspaceId(workspaceId)
    return this.todoistApiClient.listTasks(workspaceId, options)
  }

  getTask(workspaceId: string, taskId: string): Promise<TodoistTask> {
    this.validateWorkspaceId(workspaceId)
    this.validateTaskId(taskId)
    return this.todoistApiClient.getTask(workspaceId, taskId)
  }

  listProjects(workspaceId: string): Promise<TodoistProject[]> {
    this.validateWorkspaceId(workspaceId)
    return this.todoistApiClient.listProjects(workspaceId)
  }

  listLabels(workspaceId: string): Promise<TodoistLabel[]> {
    this.validateWorkspaceId(workspaceId)
    return this.todoistApiClient.listLabels(workspaceId)
  }

  async createTask(workspaceId: string, draft: TaskDraft): Promise<TodoistTask> {
    this.validateWorkspaceId(workspaceId)
    const content = draft.content.trim()
    if (!content || content.length > 500) throw new Error('Task name must be between 1 and 500 characters.')
    if ((draft.description?.length ?? 0) > 5000) throw new Error('Description must be 5,000 characters or less.')
    this.validatePriority(draft.priority)
    this.validateDate(draft.due_date)
    this.validateLabels(draft.labels)
    return this.todoistApiClient.createTask(workspaceId, { ...draft, content })
  }

  async updateTask(workspaceId: string, taskId: string, patch: TaskPatch): Promise<TodoistTask> {
    this.validateWorkspaceId(workspaceId)
    this.validateTaskId(taskId)
    if (Object.keys(patch).length === 0) throw new Error('Provide at least one field to update.')
    if (patch.content !== undefined && (!patch.content.trim() || patch.content.length > 500)) {
      throw new Error('Task name must be between 1 and 500 characters.')
    }
    if (patch.description !== undefined && patch.description.length > 5000) {
      throw new Error('Description must be 5,000 characters or less.')
    }
    this.validatePriority(patch.priority)
    this.validateDate(patch.due_date)
    this.validateLabels(patch.labels)
    return this.todoistApiClient.updateTask(workspaceId, taskId, patch)
  }

  async reorderTask(workspaceId: string, taskId: string, position: number): Promise<TodoistTask> {
    this.validateWorkspaceId(workspaceId)
    this.validateTaskId(taskId)
    if (!Number.isInteger(position) || position < 1 || position > 2147483647) {
      throw new Error('Task order must be a valid Todoist position.')
    }
    return this.todoistApiClient.reorderTask(workspaceId, taskId, position)
  }

  async completeTask(workspaceId: string, taskId: string): Promise<{ completed: true }> {
    this.validateWorkspaceId(workspaceId)
    this.validateTaskId(taskId)
    await this.todoistApiClient.completeTask(workspaceId, taskId)
    return { completed: true }
  }

  async reopenTask(workspaceId: string, taskId: string): Promise<{ reopened: true }> {
    this.validateWorkspaceId(workspaceId)
    this.validateTaskId(taskId)
    await this.todoistApiClient.reopenTask(workspaceId, taskId)
    return { reopened: true }
  }

  async deleteTask(workspaceId: string, taskId: string): Promise<{ deleted: true; subtasks_also_deleted: true }> {
    this.validateWorkspaceId(workspaceId)
    this.validateTaskId(taskId)
    await this.todoistApiClient.deleteTask(workspaceId, taskId)
    return { deleted: true, subtasks_also_deleted: true }
  }

  async listCompletedTasks(workspaceId: string, since: string, until: string): Promise<TodoistTask[]> {
    this.validateWorkspaceId(workspaceId)
    this.validateCompletionRange(since, until)
    const tasks = await this.todoistApiClient.listCompletedTasks(workspaceId, since, until)
    return tasks.map((task) => ({ ...task, is_completed: true }))
  }

  private validateCompletionRange(since: string, until: string): void {
    const start = new Date(since)
    const end = new Date(until)
    const utcIsoDateTime = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/
    if (
      !utcIsoDateTime.test(since) || !utcIsoDateTime.test(until) ||
      !Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) ||
      start.toISOString().slice(0, 10) !== since.slice(0, 10) ||
      end.toISOString().slice(0, 10) !== until.slice(0, 10) || end <= start
    ) {
      throw new Error('Completion history requires a valid, increasing date-time range.')
    }

    const targetMonth = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 3, 1))
    const lastDay = new Date(Date.UTC(targetMonth.getUTCFullYear(), targetMonth.getUTCMonth() + 1, 0)).getUTCDate()
    const maximumEnd = new Date(Date.UTC(
      targetMonth.getUTCFullYear(),
      targetMonth.getUTCMonth(),
      Math.min(start.getUTCDate(), lastDay),
      start.getUTCHours(),
      start.getUTCMinutes(),
      start.getUTCSeconds(),
      start.getUTCMilliseconds(),
    ))
    if (end > maximumEnd) throw new Error('Completion history is limited to three calendar months per request.')
  }

  private validateTaskId(taskId: string): void {
    if (!taskId.trim() || taskId.length > 128) throw new Error('Enter a valid Todoist task ID.')
  }

  private validateWorkspaceId(workspaceId: string): void {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(workspaceId)) {
      throw new Error('Choose a valid workspace.')
    }
  }

  private validatePriority(priority: number | undefined): void {
    if (priority !== undefined && (!Number.isInteger(priority) || priority < 1 || priority > 4)) {
      throw new Error('Priority must be between 1 and 4.')
    }
  }

  private validateDate(date: string | null | undefined): void {
    if (date === undefined || date === null) return
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('Due date must use YYYY-MM-DD format.')
    const [year, month, day] = date.split('-').map(Number)
    const parsed = new Date(Date.UTC(year ?? 0, (month ?? 1) - 1, day ?? 0))
    if (parsed.getUTCFullYear() !== year || parsed.getUTCMonth() !== (month ?? 0) - 1 || parsed.getUTCDate() !== day) {
      throw new Error('Due date must use YYYY-MM-DD format.')
    }
  }

  private validateLabels(labels: string[] | undefined): void {
    if (labels === undefined) return
    if (labels.length > 50 || labels.some((label) => !label.trim() || label.length > 100)) {
      throw new Error('Use up to 50 non-empty labels, each 100 characters or less.')
    }
  }
}
