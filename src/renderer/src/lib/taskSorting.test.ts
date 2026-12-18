import { describe, expect, it } from 'vitest'
import type { TodoistTask } from '../../../shared/domain'
import { groupTasks, sortTasks } from './taskSorting'

const task = (id: string, overrides: Partial<TodoistTask> = {}): TodoistTask => ({
  id, content: id, description: '', project_id: null, labels: [], priority: 1, due: null, ...overrides,
})

const projectName = (item: TodoistTask): string => item.project_id ?? 'Inbox'

describe('task sorting', () => {
  const tasks = [
    task('b', { priority: 2, due: { date: '2026-10-21' }, project_id: 'Work' }),
    task('a', { priority: 4, project_id: 'Home' }),
    task('c', { priority: 4, due: { date: '2026-10-18' } }),
  ]

  it('keeps Todoist order for manual sort and reverses it when descending', () => {
    expect(sortTasks(tasks, 'manual', 'asc', projectName).map(({ id }) => id)).toEqual(['b', 'a', 'c'])
    expect(sortTasks(tasks, 'manual', 'desc', projectName).map(({ id }) => id)).toEqual(['c', 'a', 'b'])
  })

  it('sorts by due date with undated tasks last', () => {
    expect(sortTasks(tasks, 'due', 'asc', projectName).map(({ id }) => id)).toEqual(['c', 'b', 'a'])
  })

  it('sorts by priority highest first and keeps a stable order for ties', () => {
    expect(sortTasks(tasks, 'priority', 'asc', projectName).map(({ id }) => id)).toEqual(['a', 'c', 'b'])
  })

  it('sorts by name and project', () => {
    expect(sortTasks(tasks, 'name', 'asc', projectName).map(({ id }) => id)).toEqual(['a', 'b', 'c'])
    expect(sortTasks(tasks, 'project', 'asc', projectName).map(({ id }) => id)).toEqual(['a', 'c', 'b'])
  })
})

describe('task grouping', () => {
  it('groups due tasks relative to today', () => {
    const groups = groupTasks([
      task('late', { due: { date: '2026-10-18' } }),
      task('now', { due: { date: '2026-10-19' } }),
      task('next', { due: { date: '2026-10-20' } }),
      task('soon', { due: { date: '2026-10-24' } }),
      task('far', { due: { date: '2026-12-01' } }),
      task('none'),
    ], 'due', projectName, '2026-10-19')
    expect(groups.map(({ label, tasks }) => [label, tasks.length])).toEqual([
      ['Overdue', 1], ['Today', 1], ['Tomorrow', 1], ['Next 7 days', 1], ['Later', 1], ['No date', 1],
    ])
  })

  it('returns one unlabeled group for manual order', () => {
    expect(groupTasks([task('a')], 'manual', projectName, '2026-10-19')).toEqual([{ id: 'all', label: '', tasks: [task('a')] }])
  })
})
