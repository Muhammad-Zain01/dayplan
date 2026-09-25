import type Database from 'better-sqlite3'
import type { TaskTemplate } from '../../shared/domain'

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
      FROM task_templates WHERE workspace_id = ? ORDER BY updated_at DESC, name COLLATE NOCASE
    `).all(workspaceId) as TemplateRow[]
    return rows.map((row) => this.toTemplate(row))
  }

  get(workspaceId: string, templateId: string): TaskTemplate | null {
    const row = this.database.prepare(`
      SELECT id, name, tasks_json, created_at, updated_at
      FROM task_templates WHERE workspace_id = ? AND id = ?
    `).get(workspaceId, templateId) as TemplateRow | undefined
    return row ? this.toTemplate(row) : null
  }

  save(workspaceId: string, template: TaskTemplate): TaskTemplate {
    this.database.prepare(`
      INSERT INTO task_templates(id, workspace_id, name, tasks_json, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        name = excluded.name,
        tasks_json = excluded.tasks_json,
        updated_at = excluded.updated_at
      WHERE task_templates.workspace_id = excluded.workspace_id
    `).run(template.id, workspaceId, template.name, JSON.stringify(template.tasks), template.createdAt, template.updatedAt)
    return template
  }

  delete(workspaceId: string, templateId: string): boolean {
    return this.database.prepare('DELETE FROM task_templates WHERE workspace_id = ? AND id = ?')
      .run(workspaceId, templateId).changes > 0
  }

  private toTemplate(row: TemplateRow): TaskTemplate {
    let tasks: unknown
    try {
      tasks = JSON.parse(row.tasks_json)
    } catch {
      throw new Error('Saved template data is invalid.')
    }
    if (!Array.isArray(tasks) || !tasks.every((task) => typeof task === 'string')) {
      throw new Error('Saved template data is invalid.')
    }
    return { id: row.id, name: row.name, tasks, createdAt: row.created_at, updatedAt: row.updated_at }
  }
}
