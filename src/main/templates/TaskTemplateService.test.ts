import Database from 'better-sqlite3'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseMigrator } from '../database/DatabaseMigrator'
import { TaskTemplateRepository } from './TaskTemplateRepository'
import { TaskTemplateService } from './TaskTemplateService'

const databases: Database.Database[] = []
const temporaryDirectories: string[] = []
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
  const service = new TaskTemplateService(repository, { createTask } as never, workspaceService as never)
  return { database, workspaceId, service, createTask }
}

describe('TaskTemplateService', () => {
  it('stores templates per workspace and runs each task through the shared task service', async () => {
    const { database, workspaceId, service, createTask } = createService()
    const secondWorkspaceId = '00000000-0000-4000-8000-000000000002'
    database.prepare('INSERT INTO workspaces(id, name, created_at, updated_at) VALUES (?, ?, ?, ?)')
      .run(secondWorkspaceId, 'Second', '2026-09-25T00:00:00Z', '2026-09-25T00:00:00Z')

    const template = service.create(workspaceId, { name: '  Weekly review  ', tasks: ['  Review goals  ', 'Plan next week'] })

    expect(service.list(workspaceId)).toEqual([template])
    expect(service.list(secondWorkspaceId)).toEqual([])
    expect(await service.run(workspaceId, template.id)).toEqual({ createdCount: 2, totalCount: 2 })
    expect(createTask).toHaveBeenNthCalledWith(1, workspaceId, { content: 'Review goals' })
    expect(createTask).toHaveBeenNthCalledWith(2, workspaceId, { content: 'Plan next week' })
    expect(database.prepare('SELECT version FROM schema_migrations ORDER BY version').all()).toEqual([{ version: 1 }, { version: 2 }, { version: 3 }, { version: 4 }])
  })

  it('reports partial Todoist creation so a retry cannot silently duplicate completed tasks', async () => {
    const createTask = vi.fn().mockResolvedValueOnce({}).mockRejectedValueOnce(new Error('Todoist returned an error (429).'))
    const { workspaceId, service } = createService(createTask)
    const template = service.create(workspaceId, { name: 'Morning', tasks: ['First', 'Second', 'Third'] })

    expect(await service.run(workspaceId, template.id)).toEqual({
      createdCount: 1,
      totalCount: 3,
      error: 'Todoist returned an error (429).',
    })
    expect(createTask).toHaveBeenCalledTimes(2)
  })
})
