import * as z from 'zod/v4'
import { TaskTemplateTasksSchema } from '../../shared/taskTemplateSchemas'
import type { DatabaseMigration } from '../database/migrations/types'

const StoredTasksSchema = z.union([
  TaskTemplateTasksSchema,
  z.array(z.string().trim().min(1).max(500)).min(1).max(50)
    .transform((tasks) => tasks.map((content) => ({ content, priority: 1 }))),
])

export const taskTemplatePriorityMigration: DatabaseMigration = {
  version: 5,
  apply(database) {
    const rows = database.prepare('SELECT id, tasks_json FROM task_templates').all() as { id: string; tasks_json: string }[]
    const update = database.prepare('UPDATE task_templates SET tasks_json = ? WHERE id = ?')
    for (const row of rows) {
      let stored: unknown
      try {
        stored = JSON.parse(row.tasks_json)
      } catch {
        throw new Error('Saved template data is invalid. Priority migration could not be completed.')
      }
      const result = StoredTasksSchema.safeParse(stored)
      if (!result.success) throw new Error('Saved template data is invalid. Priority migration could not be completed.')
      update.run(JSON.stringify(result.data), row.id)
    }
  },
}
