import { randomUUID } from 'node:crypto'
import type { TaskTemplate, TaskTemplateDraft, TaskTemplateRunResult } from '../../shared/domain'
import type { TaskApplicationService } from '../tasks/TaskApplicationService'
import type { WorkspaceApplicationService } from '../workspaces/WorkspaceApplicationService'
import type { TaskTemplateRepository } from './TaskTemplateRepository'

export class TaskTemplateService {
  constructor(
    private readonly repository: TaskTemplateRepository,
    private readonly taskService: TaskApplicationService,
    private readonly workspaceService: WorkspaceApplicationService,
  ) {}

  list(workspaceId: string): TaskTemplate[] {
    this.workspaceService.assertUsableWorkspace(workspaceId)
    return this.repository.list(workspaceId)
  }

  create(workspaceId: string, draft: TaskTemplateDraft): TaskTemplate {
    this.workspaceService.assertUsableWorkspace(workspaceId)
    const normalized = this.validateDraft(draft)
    const now = new Date().toISOString()
    return this.repository.save(workspaceId, { id: randomUUID(), ...normalized, createdAt: now, updatedAt: now })
  }

  update(workspaceId: string, templateId: string, draft: TaskTemplateDraft): TaskTemplate {
    this.workspaceService.assertUsableWorkspace(workspaceId)
    const previous = this.requireTemplate(workspaceId, templateId)
    const normalized = this.validateDraft(draft)
    return this.repository.save(workspaceId, { ...previous, ...normalized, updatedAt: new Date().toISOString() })
  }

  delete(workspaceId: string, templateId: string): void {
    this.workspaceService.assertUsableWorkspace(workspaceId)
    if (!this.repository.delete(workspaceId, templateId)) throw new Error('The template could not be found.')
  }

  async run(workspaceId: string, templateId: string): Promise<TaskTemplateRunResult> {
    this.workspaceService.assertUsableWorkspace(workspaceId)
    const template = this.requireTemplate(workspaceId, templateId)
    let createdCount = 0
    for (const content of template.tasks) {
      try {
        await this.taskService.createTask(workspaceId, { content })
        createdCount += 1
      } catch (caught) {
        return {
          createdCount,
          totalCount: template.tasks.length,
          error: caught instanceof Error ? caught.message : 'Todoist could not create a task.',
        }
      }
    }
    return { createdCount, totalCount: template.tasks.length }
  }

  private requireTemplate(workspaceId: string, templateId: string): TaskTemplate {
    if (!/^[0-9a-f-]{36}$/i.test(templateId)) throw new Error('Choose a valid template.')
    const template = this.repository.get(workspaceId, templateId)
    if (!template) throw new Error('The template could not be found.')
    return template
  }

  private validateDraft(draft: TaskTemplateDraft): TaskTemplateDraft {
    const name = draft.name.trim()
    const tasks = draft.tasks.map((task) => task.trim()).filter(Boolean)
    if (!name || name.length > 80) throw new Error('Template name must be 1 to 80 characters.')
    if (tasks.length < 1 || tasks.length > 50) throw new Error('Add between 1 and 50 tasks.')
    if (tasks.some((task) => task.length > 500)) throw new Error('Each task must be 500 characters or less.')
    return { name, tasks }
  }
}
