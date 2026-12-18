import type Database from 'better-sqlite3'
import type { TaskTemplate } from '../../shared/domain'
import { nextUpdatedAt } from '../database/timestamps'
import { TaskTemplateTasksSchema } from '../../shared/taskTemplateSchemas'

interface TemplateRow {
  id: string
  name: string
  tasks_json: string
  created_at: string
  updated_at: string
}

export class TaskTemplateRepository {
  constructor(private readonly database: Database.Database) {}

  list(workspaceId: string): TaskTemplate[] {
    const rows = this.database.prepare(`
      SELECT id, name, tasks_json, created_at, updated_at
      FROM task_templates WHERE workspace_id = ? AND deleted_at IS NULL ORDER BY updated_at DESC, name COLLATE NOCASE
    `).all(workspaceId) as TemplateRow[]
    return rows.map((row) => this.toTemplate(row))
  }

  get(workspaceId: string, templateId: string): TaskTemplate | null {
    const row = this.database.prepare(`
      SELECT id, name, tasks_json, created_at, updated_at
      FROM task_templates WHERE workspace_id = ? AND id = ? AND deleted_at IS NULL
    `).get(workspaceId, templateId) as TemplateRow | undefined
    return row ? this.toTemplate(row) : null
  }

  save(workspaceId: string, template: TaskTemplate): TaskTemplate {
    const result = this.database.prepare(`
      INSERT INTO task_templates(id, workspace_id, name, tasks_json, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        name = excluded.name,
        tasks_json = excluded.tasks_json,
        updated_at = excluded.updated_at
      WHERE task_templates.workspace_id = excluded.workspace_id AND task_templates.deleted_at IS NULL
    `).run(template.id, workspaceId, template.name, JSON.stringify(template.tasks), template.createdAt, template.updatedAt)
    if (result.changes === 0) throw new Error('The template could not be found.')
    return template
  }

  /** Keeps the row so the deletion can reach the backup. */
  delete(workspaceId: string, templateId: string, now: Date = new Date()): boolean {
    const template = this.get(workspaceId, templateId)
    if (!template) return false
    const deletedAt = nextUpdatedAt(template.updatedAt, now)
    return this.database.prepare(`
      UPDATE task_templates SET deleted_at = ?, updated_at = ? WHERE workspace_id = ? AND id = ? AND deleted_at IS NULL
    `).run(deletedAt, deletedAt, workspaceId, templateId).changes > 0
  }

  private toTemplate(row: TemplateRow): TaskTemplate {
    let tasks: unknown
    try {
      tasks = JSON.parse(row.tasks_json)
    } catch {
      throw new Error('Saved template data is invalid.')
    }
    const result = TaskTemplateTasksSchema.safeParse(tasks)
    if (!result.success) throw new Error('Saved template data is invalid.')
    return { id: row.id, name: row.name, tasks: result.data, createdAt: row.created_at, updatedAt: row.updated_at }
  }
}
