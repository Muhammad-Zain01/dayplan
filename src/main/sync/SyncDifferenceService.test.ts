import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { goalDraft } from '../testing/goalFixtures'
import { SyncFixture } from '../testing/syncFixtures'
import { WORKSPACE_ID } from '../testing/testDatabase'
import { TestRemote } from '../testing/testRemote'
import { SyncApplicationService } from './SyncApplicationService'
import { SyncScheduler } from './SyncScheduler'

let remote: TestRemote
let fixture: SyncFixture
beforeAll(async () => { remote = await TestRemote.create() })
afterAll(() => remote.dispose())
beforeEach(async () => {
  fixture = new SyncFixture(remote).connect()
  fixture.seed()
  await fixture.sync.run()
})
afterEach(async () => { fixture.sync.stop(); fixture.cleanUp(); await remote.reset() })

const problems = { waiting: 0, missing: 0, only_remote: 0, older: 0, newer: 0 }

describe('SyncDifferenceService', () => {
  it('reports that everything matches after a sync', async () => {
    const report = await fixture.differences.check()
    expect(report.totals).toEqual({ ...problems, matching: expect.any(Number) })
    expect(report.totals.matching).toBeGreaterThan(15)
    expect(report.tables).toHaveLength(8)
    expect(report.tables.every((table) => Object.keys(table.samples).length === 0)).toBe(true)
  })

  it('tells every kind of difference apart', async () => {
    const goal = (title: string) => fixture.service.create(WORKSPACE_ID, goalDraft({ title }))
    const [waiting, missing, older, newer, deletedThere] = [goal('waiting'), goal('missing'), goal('older'), goal('newer'), goal('deleted there')]
    await fixture.sync.run()
    fixture.service.update(WORKSPACE_ID, waiting!.id, goalDraft({ title: 'waiting, edited' }))
    const onlyRemote = '00000000-0000-4000-8000-00000000abcd'
    await remote.admin('DELETE FROM dayplan.goals WHERE id = $1', [missing!.id])
    await remote.admin("UPDATE dayplan.goals SET updated_at = updated_at - interval '1 hour' WHERE id = $1", [older!.id])
    await remote.admin("UPDATE dayplan.goals SET updated_at = updated_at + interval '1 hour' WHERE id = $1", [newer!.id])
    await remote.admin('UPDATE dayplan.goals SET deleted_at = now() WHERE id = $1', [deletedThere!.id])
    await remote.admin("INSERT INTO dayplan.workspaces (id, name, created_at, updated_at) VALUES ($1, 'Elsewhere', now(), now())", [onlyRemote])

    const report = await fixture.differences.check()
    const goals = report.tables.find((table) => table.table === 'goals')!
    expect(goals.counts).toMatchObject({ waiting: 1, missing: 1, older: 1, newer: 2, only_remote: 0 })
    expect(goals.samples).toEqual({ missing: [missing!.id], older: [older!.id], newer: expect.arrayContaining([newer!.id, deletedThere!.id]) })
    expect(report.tables.find((table) => table.table === 'workspaces')!.samples).toEqual({ only_remote: [onlyRemote] })
    expect(JSON.stringify(report)).not.toMatch(/Elsewhere|edited|deleted there/)
  })

  it('uploads missing records and leaves newer ones as they are in Supabase', async () => {
    const missing = fixture.service.create(WORKSPACE_ID, goalDraft({ title: 'missing' }))
    const newer = fixture.service.create(WORKSPACE_ID, goalDraft({ title: 'newer' }))
    await fixture.sync.run()
    await remote.admin('DELETE FROM dayplan.goals WHERE id = $1', [missing.id])
    await remote.admin("UPDATE dayplan.goals SET title = 'Edited there', updated_at = updated_at + interval '1 hour' WHERE id = $1", [newer.id])
    const scheduler = new SyncScheduler(fixture.sync, () => true)
    const report = await new SyncApplicationService(fixture.connection, fixture.sync, scheduler, fixture.differences, fixture.goalSync).repairDifferences()
    scheduler.stop()
    expect(report.totals).toMatchObject(problems)
    expect(fixture.service.get(WORKSPACE_ID, missing.id).title).toBe('missing')
    expect(fixture.service.get(WORKSPACE_ID, newer.id).title).toBe('Edited there')
    expect(fixture.sync.getStatus().lastRun?.uploaded).toEqual({ goals: 1 })
    expect(await remote.admin('SELECT title FROM dayplan.goals WHERE id = $1', [missing.id])).toEqual([{ title: 'missing' }])
    expect(await remote.admin('SELECT title FROM dayplan.goals WHERE id = $1', [newer.id])).toEqual([{ title: 'Edited there' }])
  })

  it('shows an active timer as waiting, not as a problem', async () => {
    fixture.sessions.createSession(WORKSPACE_ID, 'focus', 600, new Date())
    expect((await fixture.differences.check()).totals).toMatchObject({ ...problems, waiting: 2 })
  })

  it('refuses to compare with another project', async () => {
    await remote.admin("UPDATE dayplan.meta SET value = 'another'")
    await expect(fixture.differences.check()).rejects.toThrow('backed up')
    await remote.reset()
    await expect(fixture.differences.check()).rejects.toThrow('backed up')
  })
})
