import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { goalDraft } from '../../testing/goalFixtures'
import { SyncFixture } from '../../testing/syncFixtures'
import { WORKSPACE_ID } from '../../testing/testDatabase'
import { TestRemote } from '../../testing/testRemote'
import { RemoteSchemaMigrator } from '../remote/RemoteSchemaMigrator'
import { REMOTE_MIGRATIONS } from '../remote/remoteMigrations'

let remote: TestRemote
let fixture: SyncFixture
beforeEach(async () => { remote = await TestRemote.create(); fixture = new SyncFixture(remote).connect() })
afterEach(async () => { fixture.sync.stop(); fixture.cleanUp(); await remote.dispose() })

const sync = async (): Promise<void> => { expect(await fixture.sync.run()).toBe('completed') }

describe('goal types and measures in Supabase', () => {
  it('converts priority to types on upgrade without moving change times', async () => {
    await new RemoteSchemaMigrator(REMOTE_MIGRATIONS.filter((migration) => migration.version <= 3)).migrate(remote, 'marker')
    await remote.admin(`INSERT INTO dayplan.workspaces (id, name, created_at, updated_at) VALUES ('${WORKSPACE_ID}', 'Work', now(), now())`)
    const goal = (id: string, priority: number, parent: string | null): string => `('00000000-0000-4000-8000-00000000000${id}', '${WORKSPACE_ID}', 'week', '2026-12-14', 'Goal ${id}', 4, 'posts', ${priority}, '2026-12-20', ${parent ? `'00000000-0000-4000-8000-00000000000${parent}'` : 'NULL'}, '2026-12-14T00:00:00Z')`
    await remote.admin(`INSERT INTO dayplan.goals (id, workspace_id, period_type, period_start, title, target_value, unit, priority, deadline, parent_goal_id, updated_at)
      VALUES ${goal('1', 4, null)}, ${goal('2', 4, '1')}, ${goal('3', 2, null)}`)

    await new RemoteSchemaMigrator().migrate(remote, 'marker')

    expect(await remote.admin('SELECT title, goal_type, measure, parent_goal_id IS NOT NULL AS linked, updated_at = \'2026-12-14T00:00:00Z\'::timestamptz AS untouched FROM dayplan.goals ORDER BY title')).toEqual([
      { title: 'Goal 1', goal_type: 'primary', measure: 'number', linked: false, untouched: true },
      { title: 'Goal 2', goal_type: 'supporting', measure: 'number', linked: true, untouched: true },
      { title: 'Goal 3', goal_type: 'secondary', measure: 'number', linked: false, untouched: true },
    ])
  })

  it('syncs stages, supporting goals in the same period, and edits from the dashboard', async () => {
    const stages = ['A1', 'A2', 'B1'].map((name) => ({ name, date: null }))
    const main = fixture.service.create(WORKSPACE_ID, goalDraft({ title: 'German', type: 'primary', measure: 'stages', stages }))
    const helper = fixture.service.create(WORKSPACE_ID, goalDraft({ title: 'Course', measure: 'percentage', parentGoalId: main.id }))
    fixture.service.addProgress(WORKSPACE_ID, helper.id, { amount: 40, recordedOn: '2026-12-18' })
    await sync()
    expect(await remote.admin('SELECT title, goal_type, measure FROM dayplan.goals ORDER BY title')).toEqual([
      { title: 'Course', goal_type: 'supporting', measure: 'percentage' },
      { title: 'German', goal_type: 'primary', measure: 'stages' },
    ])
    await sync()
    expect(fixture.sync.getStatus()).toMatchObject({ pendingChanges: 0, goalConflicts: 0 })

    await remote.admin(`UPDATE dayplan.goals SET stages = '[{"name":"A1","date":null}, {"name":"A2","date":null}]', target_value = 1 WHERE title = 'German'`)
    await sync()
    expect(fixture.service.get(WORKSPACE_ID, main.id)).toMatchObject({ targetValue: 1, stages: [{ name: 'A1' }, { name: 'A2' }] })

    // A target that doesn't match the stages is left alone on both sides.
    await remote.admin("UPDATE dayplan.goals SET target_value = 7 WHERE title = 'German'")
    await sync()
    expect(fixture.service.get(WORKSPACE_ID, main.id).targetValue).toBe(1)
    expect(fixture.sync.getStatus().lastRun?.unreadableGoals).toBe(1)
  })

  it('does not report a conflict for a change made before the upgrade', async () => {
    const goal = fixture.service.create(WORKSPACE_ID, goalDraft())
    await sync()
    fixture.service.update(WORKSPACE_ID, goal.id, goalDraft({ type: 'primary' }))
    await sync()
    expect(fixture.sync.getStatus()).toMatchObject({ pendingChanges: 0, goalConflicts: 0 })
    expect(await remote.admin('SELECT goal_type FROM dayplan.goals')).toEqual([{ goal_type: 'primary' }])
  })
})

describe('checklists in Supabase', () => {
  const checklist = [{ name: 'Grammar', weight: 60 }, { name: 'Speaking' }]

  it('syncs the items and keeps ticks made in both places', async () => {
    const goal = fixture.service.create(WORKSPACE_ID, goalDraft({ measure: 'checklist', checklist }))
    const [grammar, speaking] = goal.checklist!
    await sync()
    fixture.service.setChecklistItem(WORKSPACE_ID, goal.id, grammar!.id, true)
    // Another computer ticks the second item, and the first one too.
    for (const item of [grammar!, speaking!]) {
      await remote.admin(`INSERT INTO dayplan.goal_progress_entries (goal_id, item_id, amount, recorded_on) VALUES ('${goal.id}', '${item.id}', 1, '2026-12-17')`)
    }
    await sync()
    expect(fixture.service.get(WORKSPACE_ID, goal.id)).toMatchObject({ status: 'completed', progress: { value: 100, doneItemIds: [grammar!.id, speaking!.id] } })
    await sync()
    expect(fixture.sync.getStatus()).toMatchObject({ pendingChanges: 0, goalConflicts: 0 })

    fixture.service.setChecklistItem(WORKSPACE_ID, goal.id, grammar!.id, false)
    await sync()
    expect(await remote.admin('SELECT COUNT(*)::int AS live FROM dayplan.goal_progress_entries WHERE deleted_at IS NULL')).toEqual([{ live: 1 }])
  })

  it('upgrades a backup made before checklists', async () => {
    await new RemoteSchemaMigrator(REMOTE_MIGRATIONS.filter((migration) => migration.version <= 4)).migrate(remote, 'marker')
    await remote.admin(`INSERT INTO dayplan.workspaces (id, name, created_at, updated_at) VALUES ('${WORKSPACE_ID}', 'Work', now(), now())`)
    const insert = `INSERT INTO dayplan.goals (workspace_id, period_type, period_start, title, target_value, unit, measure, deadline)
      VALUES ('${WORKSPACE_ID}', 'week', '2026-12-14', 'English', 100, '%', 'checklist', '2026-12-20')`
    await expect(remote.admin(insert)).rejects.toThrow('goals_measure_check')

    await new RemoteSchemaMigrator().migrate(remote, 'marker')

    await remote.admin(insert)
    expect(await remote.admin('SELECT measure, checklist FROM dayplan.goals')).toEqual([{ measure: 'checklist', checklist: null }])
  })
})
