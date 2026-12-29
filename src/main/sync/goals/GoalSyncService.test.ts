import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { goalDraft } from '../../testing/goalFixtures'
import { SyncFixture } from '../../testing/syncFixtures'
import { WORKSPACE_ID } from '../../testing/testDatabase'
import { TestRemote } from '../../testing/testRemote'

let remote: TestRemote
let fixture: SyncFixture
beforeAll(async () => { remote = await TestRemote.create() })
afterAll(() => remote.dispose())
beforeEach(() => { fixture = new SyncFixture(remote).connect() })
afterEach(async () => { fixture.sync.stop(); fixture.cleanUp(); await remote.reset() })

const sync = async (): Promise<void> => { expect(await fixture.sync.run()).toBe('completed') }
const localGoal = (id: string) => fixture.service.get(WORKSPACE_ID, id)
const remoteGoals = () => remote.admin<{ title: string; target: number; status: string; deleted: boolean }>('SELECT title, target_value::float8 AS target, status, deleted_at IS NOT NULL AS deleted FROM dayplan.goals ORDER BY title')
const addProgress = (id: string, amount: number) => fixture.service.addProgress(WORKSPACE_ID, id, { amount, recordedOn: '2026-12-18' })
const uploaded = (): number => Object.values(fixture.sync.getStatus().lastRun?.uploaded ?? {}).reduce((sum, count) => sum + count, 0)

async function syncedGoal(title = 'Write posts'): Promise<string> {
  const { id } = fixture.service.create(WORKSPACE_ID, goalDraft({ title }))
  await sync()
  return id
}

/** Nothing waits, and another run neither uploads nor changes anything. */
async function expectSettled(): Promise<void> {
  expect(fixture.sync.getStatus()).toMatchObject({ pendingChanges: 0, goalConflicts: 0 })
  fixture.onSynced.mockClear()
  await sync()
  expect(uploaded()).toBe(0)
  expect(fixture.onSynced).not.toHaveBeenCalled()
}

describe('changes made only in Supabase', () => {
  it('brings in an edit from the dashboard, which never sets a change time', async () => {
    const id = await syncedGoal()
    await remote.admin("UPDATE dayplan.goals SET title = 'Edited there', target_value = 6")
    await sync()
    expect(localGoal(id)).toMatchObject({ title: 'Edited there', targetValue: 6 })
    expect(fixture.onSynced).toHaveBeenCalled()
    await expectSettled()
  })

  it('adds goals and progress created in the dashboard', async () => {
    const id = await syncedGoal()
    await remote.admin(`INSERT INTO dayplan.goals (workspace_id, period_type, period_start, title, target_value, unit, deadline, parent_goal_id)
      VALUES ('${WORKSPACE_ID}', 'month', '2026-12-01', 'From the dashboard', 3, 'runs', '2026-12-31', NULL)`)
    await remote.admin(`INSERT INTO dayplan.goal_progress_entries (goal_id, amount, recorded_on) VALUES ('${id}', 1.5, '2026-12-17')`)
    await sync()
    expect(await fixture.service.list(WORKSPACE_ID, { periodType: 'month', periodStart: '2026-12-01' })).toMatchObject([{ title: 'From the dashboard', status: 'active', type: 'secondary', measure: 'number' }])
    expect(localGoal(id).progress.value).toBe(1.5)
    await expectSettled()
  })

  it('completes a goal when the added progress reaches the target', async () => {
    const id = await syncedGoal()
    await remote.admin(`INSERT INTO dayplan.goal_progress_entries (goal_id, amount, recorded_on) VALUES ('${id}', 4, '2026-12-17')`)
    await sync()
    expect(localGoal(id).status).toBe('completed')
    expect(await remoteGoals()).toMatchObject([{ status: 'completed' }])
    await expectSettled()
  })

  it.each([
    ['marked as deleted', "UPDATE dayplan.goals SET deleted_at = now() WHERE title = 'Parent'"],
    ['removed', "UPDATE dayplan.goals SET parent_goal_id = NULL; DELETE FROM dayplan.goals WHERE title = 'Parent'"],
  ])('deletes a goal that was %s there and unlinks the goals below it', async (_name, statements) => {
    const parent = fixture.service.create(WORKSPACE_ID, goalDraft({ title: 'Parent', periodType: 'month' }))
    const child = fixture.service.create(WORKSPACE_ID, goalDraft({ title: 'Child', parentGoalId: parent.id }))
    await sync()
    for (const statement of statements.split('; ')) await remote.admin(statement)
    await sync()
    expect(() => localGoal(parent.id)).toThrow('could not be found')
    expect(localGoal(child.id).parentGoalId).toBeNull()
    expect(await remoteGoals()).toMatchObject([{ title: 'Child', deleted: false }, { title: 'Parent', deleted: true }])
    await expectSettled()
  })

  it('removes progress that was removed there', async () => {
    const id = await syncedGoal()
    addProgress(id, 4)
    await sync()
    await remote.admin('DELETE FROM dayplan.goal_progress_entries')
    await sync()
    expect(localGoal(id)).toMatchObject({ status: 'active', progress: { value: 0 } })
    await expectSettled()
  })

  it('uploads everything again instead of deleting it when the tables were emptied', async () => {
    const id = await syncedGoal('One')
    await syncedGoal('Two')
    addProgress(id, 1)
    await sync()
    await remote.admin('TRUNCATE dayplan.workspaces CASCADE')
    await sync()
    expect(localGoal(id).progress.value).toBe(1)
    expect(await remoteGoals()).toHaveLength(2)
    await expectSettled()
  })
})

describe('changes made only here', () => {
  it('uploads an edit even when Supabase has a later change time', async () => {
    const id = await syncedGoal()
    await remote.admin("UPDATE dayplan.goals SET updated_at = '2030-01-01'")
    fixture.service.update(WORKSPACE_ID, id, goalDraft({ title: 'Edited here' }))
    await sync()
    expect(await remoteGoals()).toMatchObject([{ title: 'Edited here' }])
    await expectSettled()
  })

  it('syncs what was changed offline once the connection is back', async () => {
    const id = await syncedGoal()
    fixture.online = false
    fixture.service.update(WORKSPACE_ID, id, goalDraft({ title: 'Edited offline' }))
    expect(await fixture.sync.run()).toBe('offline')
    fixture.online = true
    await sync()
    expect(await remoteGoals()).toMatchObject([{ title: 'Edited offline' }])
  })
})

describe('changes made in both places', () => {
  async function conflict(): Promise<string> {
    const id = await syncedGoal()
    fixture.service.update(WORKSPACE_ID, id, goalDraft({ targetValue: 5 }))
    await remote.admin('UPDATE dayplan.goals SET target_value = 6')
    await sync()
    return id
  }

  it('changes neither side and shows both versions', async () => {
    const id = await conflict()
    expect(fixture.sync.getStatus()).toMatchObject({ goalConflicts: 1, pendingChanges: 1 })
    expect(fixture.goalSync.listConflicts()).toMatchObject([{ goalId: id, local: { targetValue: 5 }, remote: { targetValue: 6 } }])
    await sync()
    expect(localGoal(id).targetValue).toBe(5)
    expect(await remoteGoals()).toMatchObject([{ target: 6 }])
  })

  it.each([['local', 5], ['remote', 6]] as const)('keeps the %s version on both sides', async (choice, target) => {
    const id = await conflict()
    fixture.goalSync.resolve(id, choice)
    await sync()
    expect(localGoal(id).targetValue).toBe(target)
    expect(await remoteGoals()).toMatchObject([{ target }])
    await expectSettled()
  })

  it('asks again when the goal changed after the choice', async () => {
    const id = await conflict()
    fixture.goalSync.resolve(id, 'local')
    await remote.admin('UPDATE dayplan.goals SET target_value = 7')
    await sync()
    expect(fixture.goalSync.listConflicts()).toMatchObject([{ local: { targetValue: 5 }, remote: { targetValue: 7 } }])
    expect(() => fixture.goalSync.resolve('missing', 'local')).toThrow('nothing left to choose')
  })

  it('keeps syncing everything else', async () => {
    const id = await conflict()
    fixture.service.create(WORKSPACE_ID, goalDraft({ title: 'Another' }))
    addProgress(id, 1)
    await sync()
    expect(await remoteGoals()).toHaveLength(2)
    expect(await remote.admin('SELECT 1 FROM dayplan.goal_progress_entries')).toHaveLength(1)
  })

  it('does not ask when both sides ended up the same', async () => {
    const id = await syncedGoal()
    fixture.service.update(WORKSPACE_ID, id, goalDraft({ targetValue: 6 }))
    await remote.admin('UPDATE dayplan.goals SET target_value = 6')
    await sync()
    await expectSettled()
  })

  it('keeps progress added on both sides without asking', async () => {
    const id = await syncedGoal()
    addProgress(id, 1)
    await remote.admin(`INSERT INTO dayplan.goal_progress_entries (goal_id, amount, recorded_on) VALUES ('${id}', 2, '2026-12-17')`)
    await sync()
    expect(localGoal(id).progress.value).toBe(3)
    expect(await remote.admin('SELECT 1 FROM dayplan.goal_progress_entries')).toHaveLength(2)
    await expectSettled()
  })

  it('does not treat a goal completed here as an edit of the goal', async () => {
    const id = await syncedGoal()
    addProgress(id, 4)
    await remote.admin("UPDATE dayplan.goals SET title = 'Edited there'")
    await sync()
    expect(localGoal(id)).toMatchObject({ title: 'Edited there', status: 'completed' })
    expect(await remoteGoals()).toMatchObject([{ title: 'Edited there', status: 'completed' }])
    await expectSettled()
  })

  describe('with a deletion', () => {
    async function goalWithProgress(): Promise<string> {
      const id = await syncedGoal()
      addProgress(id, 1)
      await sync()
      return id
    }
    const liveRemoteEntries = () => remote.admin('SELECT 1 FROM dayplan.goal_progress_entries WHERE deleted_at IS NULL')

    it.each([['local', true], ['remote', false]] as const)('deleted here, edited there: keeps the %s version', async (choice, deleted) => {
      const id = await goalWithProgress()
      fixture.service.delete(WORKSPACE_ID, id)
      await remote.admin('UPDATE dayplan.goals SET target_value = 6')
      await sync()
      expect(fixture.goalSync.listConflicts()).toMatchObject([{ local: { deleted: true }, remote: { deleted: false } }])
      expect(await liveRemoteEntries()).toHaveLength(1)
      fixture.goalSync.resolve(id, choice)
      await sync()
      expect(await remoteGoals()).toMatchObject([{ deleted }])
      expect(await liveRemoteEntries()).toHaveLength(deleted ? 0 : 1)
      if (deleted) expect(() => localGoal(id)).toThrow()
      else expect(localGoal(id)).toMatchObject({ targetValue: 6, progress: { value: 1 } })
      await expectSettled()
    })

    it.each([['local', false], ['remote', true]] as const)('edited here, removed there: keeps the %s version', async (choice, deleted) => {
      const id = await goalWithProgress()
      fixture.service.update(WORKSPACE_ID, id, goalDraft({ targetValue: 5 }))
      await remote.admin('DELETE FROM dayplan.goal_progress_entries')
      await remote.admin('DELETE FROM dayplan.goals')
      await sync()
      expect(fixture.goalSync.listConflicts()).toMatchObject([{ local: { deleted: false }, remote: { deleted: true } }])
      expect(localGoal(id).progress.value).toBe(1)
      fixture.goalSync.resolve(id, choice)
      await sync()
      expect(await remoteGoals()).toMatchObject([{ deleted }])
      expect(await liveRemoteEntries()).toHaveLength(deleted ? 0 : 1)
      if (deleted) expect(() => localGoal(id)).toThrow()
      else expect(localGoal(id)).toMatchObject({ targetValue: 5, progress: { value: 1 } })
      await expectSettled()
    })
  })
})

describe('records that need care', () => {
  it('leaves a goal with invalid values alone on both sides', async () => {
    const id = await syncedGoal()
    fixture.service.update(WORKSPACE_ID, id, goalDraft({ title: 'Edited here' }))
    await remote.admin("UPDATE dayplan.goals SET period_start = '2026-12-16'")
    await sync()
    expect(fixture.sync.getStatus()).toMatchObject({ goalConflicts: 0, pendingChanges: 1, lastRun: { unreadableGoals: 1 } })
    expect(await remoteGoals()).toMatchObject([{ title: 'Write posts' }])
    expect(localGoal(id).title).toBe('Edited here')
  })

  it('ignores goals of a workspace that is not on this computer', async () => {
    await syncedGoal()
    const other = '00000000-0000-4000-8000-0000000000ff'
    await remote.admin(`INSERT INTO dayplan.workspaces (id, name, created_at, updated_at) VALUES ('${other}', 'Elsewhere', now(), now())`)
    await remote.admin(`INSERT INTO dayplan.goals (workspace_id, period_type, period_start, title, target_value, unit, deadline) VALUES ('${other}', 'week', '2026-12-14', 'Not mine', 1, 'x', '2026-12-20')`)
    await sync()
    expect(fixture.localCount('goals')).toBe(1)
    expect(fixture.sync.getStatus().lastRun).toMatchObject({ unreadableGoals: 0 })
  })

  it('puts a reviewed goal back, because it is read-only', async () => {
    fixture.seed()
    await sync()
    await remote.admin("UPDATE dayplan.goals SET title = 'Rewritten' WHERE reviewed_at IS NOT NULL")
    await sync()
    expect((await remoteGoals()).map((goal) => goal.title)).not.toContain('Rewritten')
    await expectSettled()
  })

  it('retries a goal that changed in Supabase after it was compared', async () => {
    const id = await syncedGoal()
    const pull = fixture.goalSync.pull.bind(fixture.goalSync)
    fixture.goalSync.pull = async (...input) => {
      const result = await pull(...input)
      await remote.admin("UPDATE dayplan.goals SET target_value = 6, updated_at = '2030-01-01'")
      return result
    }
    fixture.service.update(WORKSPACE_ID, id, goalDraft({ targetValue: 5 }))
    await sync()
    expect(fixture.sync.getStatus()).toMatchObject({ pendingChanges: 1, lastRun: { conflicts: 0 } })
    fixture.goalSync.pull = pull
    await sync()
    expect(fixture.goalSync.listConflicts()).toMatchObject([{ local: { targetValue: 5 }, remote: { targetValue: 6 } }])
  })

  it('upgrades from the one-way backup without asking', async () => {
    const id = await syncedGoal()
    fixture.database.prepare('DELETE FROM goal_sync_copies').run()
    fixture.service.update(WORKSPACE_ID, id, goalDraft({ title: 'Edited here' }))
    await sync()
    expect(await remoteGoals()).toMatchObject([{ title: 'Edited here' }])
    await expectSettled()
  })
})
