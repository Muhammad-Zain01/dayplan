import Database from 'better-sqlite3'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseMigrator } from '../database/DatabaseMigrator'
import { TaskTemplateRepository } from './TaskTemplateRepository'
import { ReadSourceSelector } from '../sources/ReadSourceSelector'
import { TaskTemplateService } from './TaskTemplateService'
import type { TaskTemplateTask } from '../../shared/domain'

const databases: Database.Database[] = []
const temporaryDirectories: string[] = []

function task(content: string, priority = 1): TaskTemplateTask {
  return { content, priority }
}
afterEach(() => {
  for (const database of databases.splice(0)) database.close()
  for (const directory of temporaryDirectories.splice(0)) rmSync(directory, { recursive: true, force: true })
})

function createService(createTask = vi.fn(async () => ({}))) {
  const directory = mkdtempSync(join(tmpdir(), 'dayplan-templates-'))
  temporaryDirectories.push(directory)
  const database = new Database(join(directory, 'test.sqlite3'))
  databases.push(database)
  database.pragma('foreign_keys = ON')
  const migrator = new DatabaseMigrator({ database } as never)
  migrator.migrate()
  migrator.migrate()
  const workspaceId = (database.prepare('SELECT id FROM workspaces').get() as { id: string }).id
  const repository = new TaskTemplateRepository(database)
  const workspaceService = { assertUsableWorkspace: vi.fn() }
  const service = new TaskTemplateService(repository, new ReadSourceSelector({ templates: repository } as never), { createTask } as never, workspaceService as never)
  return { database, workspaceId, service, createTask }
}

describe('TaskTemplateService', () => {
  it('stores templates per workspace and creates each title with the selected due date', async () => {
    const { database, workspaceId, service, createTask } = createService()
    const secondWorkspaceId = '00000000-0000-4000-8000-000000000002'
    database.prepare('INSERT INTO workspaces(id, name, created_at, updated_at) VALUES (?, ?, ?, ?)')
      .run(secondWorkspaceId, 'Second', '2026-09-25T00:00:00Z', '2026-09-25T00:00:00Z')

    const template = service.create(workspaceId, { name: '  Weekly review  ', tasks: [task('  Review goals  ', 4), task('Plan next week', 2)] })

    expect(await service.list(workspaceId)).toEqual([template])
    expect(await service.list(secondWorkspaceId)).toEqual([])
    expect(await service.run(workspaceId, template.id, '2026-11-05')).toEqual({ createdCount: 2, totalCount: 2 })
    expect(createTask).toHaveBeenNthCalledWith(1, workspaceId, { content: 'Review goals', priority: 4, due_date: '2026-11-05' })
    expect(createTask).toHaveBeenNthCalledWith(2, workspaceId, { content: 'Plan next week', priority: 2, due_date: '2026-11-05' })
    expect(await service.list(workspaceId)).toEqual([template])
    expect(new TaskTemplateRepository(database).get(workspaceId, template.id)?.tasks).toEqual([task('Review goals', 4), task('Plan next week', 2)])
  })

  it('reports partial Todoist creation so a retry cannot silently duplicate completed tasks', async () => {
    const createTask = vi.fn().mockResolvedValueOnce({}).mockRejectedValueOnce(new Error('Todoist returned an error (429).'))
    const { workspaceId, service } = createService(createTask)
    const template = service.create(workspaceId, { name: 'Morning', tasks: [task('First', 3), task('Second', 2), task('Third')] })

    expect(await service.run(workspaceId, template.id, '2026-11-05')).toEqual({
      createdCount: 1,
      totalCount: 3,
      error: 'Todoist returned an error (429).',
    })
    expect(createTask).toHaveBeenCalledTimes(2)
    expect(createTask).toHaveBeenNthCalledWith(1, workspaceId, { content: 'First', priority: 3, due_date: '2026-11-05' })
    expect(createTask).toHaveBeenNthCalledWith(2, workspaceId, { content: 'Second', priority: 2, due_date: '2026-11-05' })
  })

  it.each(['', 'today', '2026-02-29', '2026-11-31', '2026-13-01', '2026-11-05T00:00:00Z'])('rejects invalid or missing due date %j before creating tasks', async (dueDate) => {
    const { workspaceId, service, createTask } = createService()
    const template = service.create(workspaceId, { name: 'Morning', tasks: [task('First'), task('Second')] })

    await expect(service.run(workspaceId, template.id, dueDate)).rejects.toThrow('Choose a valid due date')
    expect(createTask).not.toHaveBeenCalled()
  })

  it('uses a fresh date on each run while preserving saved and edited task titles', async () => {
    const { workspaceId, service, createTask } = createService()
    const template = service.create(workspaceId, { name: 'Morning', tasks: [task('First'), task('Remove me')] })
    service.update(workspaceId, template.id, { name: 'Morning', tasks: [task('  First  ', 2), task('Second', 3), task('Third', 4)] })

    await service.run(workspaceId, template.id, '2026-11-05')
    await service.run(workspaceId, template.id, '2028-02-29')

    expect(createTask).toHaveBeenCalledTimes(6)
    expect(createTask).toHaveBeenNthCalledWith(3, workspaceId, { content: 'Third', priority: 4, due_date: '2026-11-05' })
    expect(createTask).toHaveBeenNthCalledWith(4, workspaceId, { content: 'First', priority: 2, due_date: '2028-02-29' })
    expect((await service.list(workspaceId))[0]?.tasks).toEqual([task('First', 2), task('Second', 3), task('Third', 4)])
  })

  it.each([0, 5, -1, 1.5])('rejects unsupported priority %j before saving', async (priority) => {
    const { workspaceId, service } = createService()
    expect(() => service.create(workspaceId, { name: 'Morning', tasks: [task('First', priority)] })).toThrow('Priority')
    expect(await service.list(workspaceId)).toEqual([])
  })

  it('keeps the saved template unchanged when an update has an invalid priority', async () => {
    const { workspaceId, service } = createService()
    const template = service.create(workspaceId, { name: 'Morning', tasks: [task('First', 4)] })
    expect(() => service.update(workspaceId, template.id, { name: 'Updated', tasks: [task('Second', 5)] })).toThrow('Priority')
    expect(await service.list(workspaceId)).toEqual([template])
  })

  it('rejects invalid saved priorities before running any task', async () => {
    const { database, workspaceId, service, createTask } = createService()
    const template = service.create(workspaceId, { name: 'Morning', tasks: [task('First', 4)] })
    database.prepare('UPDATE task_templates SET tasks_json = ? WHERE id = ?').run(JSON.stringify([task('First', 4), task('Invalid', 9)]), template.id)

    await expect(service.run(workspaceId, template.id, '2026-11-05')).rejects.toThrow('Saved template data is invalid.')
    expect(createTask).not.toHaveBeenCalled()
  })

  it('hides a deleted template everywhere, keeps its row, and refuses to bring it back', async () => {
    const { database, workspaceId, service } = createService()
    const template = service.create(workspaceId, { name: 'Morning', tasks: [task('First')] })
    service.delete(workspaceId, template.id)

    expect(await service.list(workspaceId)).toEqual([])
    expect(() => service.update(workspaceId, template.id, { name: 'Again', tasks: [task('First')] })).toThrow('could not be found')
    expect(() => service.delete(workspaceId, template.id)).toThrow('could not be found')
    expect(() => new TaskTemplateRepository(database).save(workspaceId, template)).toThrow('could not be found')
    const row = database.prepare('SELECT name, updated_at, deleted_at FROM task_templates WHERE id = ?').get(template.id) as { name: string; updated_at: string; deleted_at: string }
    expect(row.name).toBe('Morning')
    expect(row.deleted_at).toBe(row.updated_at)
    expect(row.updated_at > template.updatedAt).toBe(true)
  })
})
