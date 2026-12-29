import type { TodoistTask } from '../../../shared/domain'
import { dateKeyOffset, parseDateKey } from './format'

export type TaskSortKey = 'manual' | 'due' | 'priority' | 'project' | 'name'
export type SortDirection = 'asc' | 'desc'

export interface TaskGroup {
  id: string
  label: string
  tone?: 'danger' | 'accent'
  tasks: TodoistTask[]
}

export const TASK_SORT_OPTIONS: ReadonlyArray<{ value: TaskSortKey; label: string }> = [
  { value: 'manual', label: 'Todoist order' },
  { value: 'due', label: 'Due date' },
  { value: 'priority', label: 'Priority' },
  { value: 'project', label: 'Project' },
  { value: 'name', label: 'Name' },
]

const collator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true })

export function sortTasks(tasks: readonly TodoistTask[], key: TaskSortKey, direction: SortDirection, projectName: (task: TodoistTask) => string): TodoistTask[] {
  if (key === 'manual') return direction === 'asc' ? [...tasks] : [...tasks].reverse()
  const sign = direction === 'asc' ? 1 : -1
  const indexed = tasks.map((task, index) => ({ task, index }))
  indexed.sort((left, right) => {
    const primary = compareBy(key, left.task, right.task, projectName)
    return primary === 0 ? left.index - right.index : primary * sign
  })
  return indexed.map(({ task }) => task)
}

function compareBy(key: Exclude<TaskSortKey, 'manual'>, left: TodoistTask, right: TodoistTask, projectName: (task: TodoistTask) => string): number {
  switch (key) {
    case 'due': {
      const leftDue = left.due?.date
      const rightDue = right.due?.date
      if (leftDue === rightDue) return right.priority - left.priority
      if (!leftDue) return 1
      if (!rightDue) return -1
      return leftDue < rightDue ? -1 : 1
    }
    case 'priority':
      return right.priority - left.priority
    case 'project':
      return collator.compare(projectName(left), projectName(right))
    case 'name':
      return collator.compare(left.content, right.content)
  }
}

export function groupTasks(tasks: readonly TodoistTask[], key: TaskSortKey, projectName: (task: TodoistTask) => string, today: string): TaskGroup[] {
  if (key === 'manual' || key === 'name') return [{ id: 'all', label: '', tasks: [...tasks] }]
  const groups = new Map<string, TaskGroup>()
  for (const task of tasks) {
    const { id, label, tone } = groupFor(task, key, projectName, today)
    const group = groups.get(id) ?? { id, label, ...(tone ? { tone } : {}), tasks: [] }
    group.tasks.push(task)
    groups.set(id, group)
  }
  return [...groups.values()]
}

const priorityGroupLabels: Record<number, string> = { 4: 'Priority 1', 3: 'Priority 2', 2: 'Priority 3', 1: 'Priority 4' }

function groupFor(task: TodoistTask, key: Exclude<TaskSortKey, 'manual' | 'name'>, projectName: (task: TodoistTask) => string, today: string): { id: string; label: string; tone?: TaskGroup['tone'] } {
  if (key === 'priority') return { id: `p${task.priority}`, label: priorityGroupLabels[task.priority] ?? 'Priority 4' }
  if (key === 'project') {
    const name = projectName(task)
    return { id: `project:${name}`, label: name }
  }
  const due = task.due?.date
  if (!due) return { id: 'none', label: 'No date' }
  if (due < today) return { id: 'overdue', label: 'Overdue', tone: 'danger' }
  if (due === today) return { id: 'today', label: 'Today', tone: 'accent' }
  const base = parseDateKey(today)
  if (due === dateKeyOffset(1, base)) return { id: 'tomorrow', label: 'Tomorrow' }
  if (due <= dateKeyOffset(7, base)) return { id: 'week', label: 'Next 7 days' }
  return { id: 'later', label: 'Later' }
}
