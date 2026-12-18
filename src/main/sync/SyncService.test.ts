import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { goalDraft } from '../testing/goalFixtures'
import { TestRemote } from '../testing/testRemote'
import { SyncFixture } from '../testing/syncFixtures'
import { WORKSPACE_ID } from '../testing/testDatabase'
import { SYNCED_TABLE_NAMES } from './syncedTables'

let remote: TestRemote
let fixture: SyncFixture
beforeAll(async () => { remote = await TestRemote.create() })
afterAll(() => remote.dispose())
beforeEach(() => { fixture = new SyncFixture(remote).connect() })
afterEach(async () => { fixture.sync.stop(); fixture.cleanUp(); await remote.reset() })

const remoteCount = async (table: string): Promise<number> => (await remote.admin<{ count: number }>(`SELECT COUNT(*)::integer AS count FROM dayplan.${table}`))[0]!.count
const uploadedTotal = (): number => Object.values(fixture.sync.getStatus().lastRun?.uploaded ?? {}).reduce((sum, count) => sum + count, 0)

describe('SyncService', () => {
  it('uploads everything once, then nothing', async () => {
    fixture.seed()
    expect(await fixture.sync.run()).toBe('completed')
    for (const table of SYNCED_TABLE_NAMES) expect(await remoteCount(table), table).toBe(fixture.localCount(table))
    expect(fixture.sync.getStatus()).toMatchObject({ state: 'idle', pendingChanges: 0, error: null, lastRun: { conflicts: 0, remaining: 0, skippedActive: 0 } })
    expect(uploadedTotal()).toBeGreaterThan(15)

    expect(await fixture.sync.run()).toBe('completed')
    expect(uploadedTotal()).toBe(0)
    expect(await remote.admin('SELECT platform, app_version, last_sync_at IS NOT NULL AS synced FROM dayplan.devices')).toEqual([{ platform: 'test', app_version: '0.0.0', synced: true }])
  })

  it('keeps values exactly', async () => {
    fixture.seed()
    await fixture.sync.run()
    const [goal] = await remote.admin(`SELECT title, target_value::float8 AS target, period_start::text, parent_goal_id IS NOT NULL AS linked, status FROM dayplan.goals WHERE title = 'Publish' AND status = 'carried'`)
    expect(goal).toEqual({ title: 'Publish', target: 4, period_start: '2026-12-07', linked: true, status: 'carried' })
    expect(await remote.admin('SELECT amount::float8 AS amount, note, recorded_on::text FROM dayplan.goal_progress_entries')).toEqual([{ amount: 1.25, note: 'Draft 🎉', recorded_on: '2026-12-10' }])
    expect(await remote.admin('SELECT tasks FROM dayplan.task_templates')).toEqual([{ tasks: [{ content: 'Check inbox', priority: 4 }] }])
  })

  it('uploads in small batches without breaking links', async () => {
    fixture.seed()
    fixture.cleanUp()
    fixture = new SyncFixture(remote, 2).connect()
    fixture.seed()
    expect(await fixture.sync.run()).toBe('completed')
    for (const table of SYNCED_TABLE_NAMES) expect(await remoteCount(table), table).toBe(fixture.localCount(table))
  })

  it('uploads an edit once and keeps the newer version', async () => {
    const goal = fixture.service.create(WORKSPACE_ID, goalDraft())
    await fixture.sync.run()
    fixture.service.update(WORKSPACE_ID, goal.id, goalDraft({ title: 'Edited' }))
    await fixture.sync.run()
    expect(fixture.sync.getStatus().lastRun?.uploaded).toMatchObject({ goals: 1 })
    expect(uploadedTotal()).toBe(1)
    expect(await remote.admin('SELECT title FROM dayplan.goals')).toEqual([{ title: 'Edited' }])
  })

  it('never overwrites a newer record in Supabase', async () => {
    const goal = fixture.service.create(WORKSPACE_ID, goalDraft())
    await fixture.sync.run()
    await remote.admin("UPDATE dayplan.goals SET title = 'Edited elsewhere', updated_at = '2030-01-01'")
    fixture.service.update(WORKSPACE_ID, goal.id, goalDraft({ title: 'Edited here' }))
    expect(await fixture.sync.run()).toBe('completed')
    expect(fixture.sync.getStatus().lastRun).toMatchObject({ conflicts: 1, uploaded: { goals: 0 }, remaining: 0 })
    expect(await remote.admin('SELECT title FROM dayplan.goals')).toEqual([{ title: 'Edited elsewhere' }])
  })

  it('waits for an active timer, then uploads it', async () => {
    const session = fixture.sessions.createSession(WORKSPACE_ID, 'focus', 600, new Date('2026-12-18T09:00:00.000Z'))
    await fixture.sync.run()
    expect(await remoteCount('focus_sessions')).toBe(0)
    expect(fixture.sync.getStatus()).toMatchObject({ pendingChanges: 0, lastRun: { skippedActive: 2 } })
    fixture.sessions.pauseSession(session.id, new Date('2026-12-18T09:01:00.000Z'))
    await fixture.sync.run()
    expect(await remoteCount('focus_intervals')).toBe(0)
    fixture.sessions.endSessionEarly(session.id, new Date('2026-12-18T09:02:00.000Z'))
    await fixture.sync.run()
    expect(await remote.admin('SELECT status, actual_seconds FROM dayplan.focus_sessions')).toEqual([{ status: 'ended_early', actual_seconds: 60 }])
    expect(await remoteCount('focus_intervals')).toBe(1)
  })

  it('keeps a row queued when it changes during its upload', async () => {
    const goal = fixture.service.create(WORKSPACE_ID, goalDraft())
    let edited = false
    remote.beforeQuery = (text) => {
      if (edited || !text.includes('INSERT INTO dayplan.goals')) return
      edited = true
      fixture.service.update(WORKSPACE_ID, goal.id, goalDraft({ title: 'Edited meanwhile' }))
    }
    await fixture.sync.run()
    expect(await remote.admin('SELECT title FROM dayplan.goals')).toEqual([{ title: 'Write posts' }])
    expect(fixture.sync.getStatus()).toMatchObject({ pendingChanges: 1, lastRun: { remaining: 1 } })
    await fixture.sync.run()
    expect(await remote.admin('SELECT title FROM dayplan.goals')).toEqual([{ title: 'Edited meanwhile' }])
  })

  it('rolls back a failed batch and keeps the queue', async () => {
    fixture.service.create(WORKSPACE_ID, goalDraft())
    await fixture.sync.run()
    fixture.seed()
    const before = fixture.sync.getStatus().pendingChanges
    remote.beforeQuery = (text) => { if (text.includes('INSERT INTO dayplan.period_reviews')) throw Object.assign(new Error('secret detail'), { code: 'ECONNRESET' }) }
    expect(await fixture.sync.run()).toBe('failed')
    expect(await remoteCount('focus_sessions')).toBe(0)
    const status = fixture.sync.getStatus()
    expect(status).toMatchObject({ state: 'error', pendingChanges: before, error: { code: 'connection_lost' } })
    expect(JSON.stringify(status)).not.toContain('secret detail')
    expect(fixture.state.get().consecutiveFailures).toBe(1)

    remote.beforeQuery = () => undefined
    expect(await fixture.sync.run()).toBe('completed')
    expect(fixture.state.get()).toMatchObject({ consecutiveFailures: 0, lastErrorCode: null })
    for (const table of SYNCED_TABLE_NAMES) expect(await remoteCount(table), table).toBe(fixture.localCount(table))
  })

  it('uploads deletions', async () => {
    const goal = fixture.service.create(WORKSPACE_ID, goalDraft())
    fixture.service.addProgress(WORKSPACE_ID, goal.id, { amount: 1, recordedOn: '2026-12-18' })
    const template = fixture.addTemplate('Morning')
    await fixture.sync.run()
    fixture.service.delete(WORKSPACE_ID, goal.id)
    fixture.templates.delete(WORKSPACE_ID, template)
    await fixture.sync.run()
    for (const table of ['goals', 'goal_progress_entries', 'task_templates']) {
      expect(await remote.admin(`SELECT deleted_at IS NOT NULL AS deleted FROM dayplan.${table}`), table).toEqual([{ deleted: true }])
    }
  })

  it('never runs two uploads at once', async () => {
    fixture.seed()
    const [first, second] = [fixture.sync.run(), fixture.sync.run()]
    expect(second).toBe(first)
    expect(fixture.sync.getStatus().state).toBe('syncing')
    await first
  })

  it('does nothing while offline or disconnected', async () => {
    fixture.online = false
    remote.statements = 0
    expect(await fixture.sync.run()).toBe('offline')
    expect(fixture.sync.getStatus().state).toBe('offline')
    fixture.connection.disconnect()
    expect(await fixture.sync.run()).toBe('not_configured')
    expect(fixture.sync.getStatus().state).toBe('not_configured')
    expect(remote.statements).toBe(0)
  })

  it('leaves local data alone after the app quits mid-upload', async () => {
    fixture.seed()
    const pending = fixture.sync.getStatus().pendingChanges
    remote.beforeQuery = (text) => { if (text.includes('INSERT INTO dayplan.goals')) fixture.sync.stop() }
    expect(await fixture.sync.run()).toBe('stopped')
    expect(fixture.outbox.countReady()).toBe(pending)
    expect(await fixture.sync.run()).toBe('stopped')
  })
})

describe('project checks', () => {
  it('asks before uploading to a project that holds another backup', async () => {
    fixture.seed()
    await fixture.sync.run()
    const goals = await remoteCount('goals')

    const second = new SyncFixture(remote).connect()
    second.service.create(WORKSPACE_ID, goalDraft({ title: 'From another computer' }))
    expect(await second.sync.run()).toBe('needs_confirmation')
    expect(second.sync.getStatus()).toMatchObject({ state: 'needs_confirmation', error: null })
    expect(await remoteCount('goals')).toBe(goals)
    expect(await second.sync.confirmProjectUpload()).toBe('completed')
    expect(await remoteCount('goals')).toBe(goals + 1)
    expect(await second.sync.run()).toBe('completed')
    second.cleanUp()
  })

  it('uploads everything again when the backup was removed', async () => {
    fixture.seed()
    await fixture.sync.run()
    await remote.reset()
    expect(await fixture.sync.run()).toBe('completed')
    for (const table of SYNCED_TABLE_NAMES) expect(await remoteCount(table), table).toBe(fixture.localCount(table))
  })

  it('recognizes its own project after a crash during setup', async () => {
    remote.beforeQuery = (text) => { if (text.includes('RETURNING id')) throw new Error('crash') }
    expect(await fixture.sync.run()).toBe('failed')
    remote.beforeQuery = () => undefined
    expect(await fixture.sync.run()).toBe('completed')
  })

  it('does not ask again after reconnecting to the same project', async () => {
    await fixture.sync.run()
    fixture.connection.disconnect()
    fixture.sync.resetConnectionState()
    fixture.connect()
    expect(await fixture.sync.run()).toBe('completed')
  })

  it('stops when the backup was made by a newer Dayplan', async () => {
    await fixture.sync.run()
    await remote.admin('INSERT INTO dayplan.schema_migrations (version) VALUES (99)')
    expect(await fixture.sync.run()).toBe('failed')
    expect(fixture.sync.getStatus().error).toEqual({ code: 'schema_too_new', message: expect.stringContaining('Update Dayplan to keep syncing') })
  })

  it('drops the result of a run whose connection was replaced', async () => {
    fixture.seed()
    const pending = fixture.sync.getStatus().pendingChanges
    const uploading = Promise.withResolvers<void>()
    const held = Promise.withResolvers<void>()
    remote.beforeQuery = async (text) => {
      if (!text.includes('INSERT INTO dayplan.workspaces')) return
      uploading.resolve()
      await held.promise
    }
    const run = fixture.sync.run()
    await uploading.promise
    fixture.sync.resetConnectionState()
    held.resolve()
    expect(await run).toBe('stopped')
    expect(fixture.outbox.countReady()).toBe(pending)
  })
})
