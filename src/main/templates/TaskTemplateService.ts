import { randomUUID } from 'node:crypto'
import * as z from 'zod/v4'
import type { ReadSource, TaskTemplate, TaskTemplateDraft, TaskTemplateRunResult } from '../../shared/domain'
import { TaskTemplateDraftSchema } from '../../shared/taskTemplateSchemas'
import { nextUpdatedAt } from '../database/timestamps'
import type { ReadSourceSelector } from '../sources/ReadSourceSelector'
import type { TaskApplicationService } from '../tasks/TaskApplicationService'
import type { WorkspaceApplicationService } from '../workspaces/WorkspaceApplicationService'
import type { TaskTemplateRepository } from './TaskTemplateRepository'

export class TaskTemplateService {
  constructor(
    private readonly repository: TaskTemplateRepository,
    private readonly sources: ReadSourceSelector,
    private readonly taskService: TaskApplicationService,
    private readonly workspaceService: WorkspaceApplicationService,
    private readonly onChange: () => void = () => undefined,
  ) {}

  async list(workspaceId: string, source: ReadSource = 'local'): Promise<TaskTemplate[]> {
    this.workspaceService.assertUsableWorkspace(workspaceId)
    return this.sources.for(source).templates.list(workspaceId)
  }

  create(workspaceId: string, draft: TaskTemplateDraft): TaskTemplate {
    this.workspaceService.assertUsableWorkspace(workspaceId)
    const normalized = this.validateDraft(draft)
    const now = new Date().toISOString()
    return this.save(workspaceId, { id: randomUUID(), ...normalized, createdAt: now, updatedAt: now })
  }

  update(workspaceId: string, templateId: string, draft: TaskTemplateDraft): TaskTemplate {
    this.workspaceService.assertUsableWorkspace(workspaceId)
    const previous = this.requireTemplate(workspaceId, templateId)
    const normalized = this.validateDraft(draft)
    return this.save(workspaceId, { ...previous, ...normalized, updatedAt: nextUpdatedAt(previous.updatedAt, new Date()) })
  }

  delete(workspaceId: string, templateId: string): void {
    this.workspaceService.assertUsableWorkspace(workspaceId)
    if (!this.repository.delete(workspaceId, templateId)) throw new Error('The template could not be found.')
    this.onChange()
  }

  async run(workspaceId: string, templateId: string, dueDate: string): Promise<TaskTemplateRunResult> {
    this.workspaceService.assertUsableWorkspace(workspaceId)
    const template = this.requireTemplate(workspaceId, templateId)
    if (!z.iso.date().safeParse(dueDate).success) throw new Error('Choose a valid due date before running a template.')
    let createdCount = 0
    for (const { content, priority } of template.tasks) {
      try {
        await this.taskService.createTask(workspaceId, { content, priority, due_date: dueDate })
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

  private save(workspaceId: string, template: TaskTemplate): TaskTemplate {
    const saved = this.repository.save(workspaceId, template)
    this.onChange()
    return saved
  }

  private requireTemplate(workspaceId: string, templateId: string): TaskTemplate {
    if (!/^[0-9a-f-]{36}$/i.test(templateId)) throw new Error('Choose a valid template.')
    const template = this.repository.get(workspaceId, templateId)
    if (!template) throw new Error('The template could not be found.')
    return template
  }

  private validateDraft(draft: TaskTemplateDraft): TaskTemplateDraft {
    const result = TaskTemplateDraftSchema.safeParse(draft)
    if (!result.success) throw new Error(result.error.issues[0]?.message ?? 'The template is invalid.')
    return result.data
  }
}
