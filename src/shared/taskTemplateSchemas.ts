import * as z from 'zod/v4'

export const TaskTemplateTaskSchema = z.object({
  content: z.string().trim().min(1, 'Add a task title.').max(500, 'Each task title must be 500 characters or less.'),
  priority: z.number().int('Priority must be a whole number from 1 to 4.').min(1, 'Priority must be from 1 to 4.').max(4, 'Priority must be from 1 to 4.'),
}).strict()

export const TaskTemplateTasksSchema = z.array(TaskTemplateTaskSchema).min(1, 'Add at least one task.').max(50, 'Add up to 50 tasks.')

export const TaskTemplateDraftSchema = z.object({
  name: z.string().trim().min(1, 'Add a template name.').max(80, 'Template name must be 80 characters or less.'),
  tasks: TaskTemplateTasksSchema,
}).strict()
