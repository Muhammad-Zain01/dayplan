import { goalDraft } from '../../testing/goalFixtures'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { FocusCalendarService } from '../../calendar/FocusCalendarService'
import { FocusDashboardService } from '../../focus/FocusDashboardService'
import { GoalProgressRepository } from '../../goals/GoalProgressRepository'
import { GoalRepository } from '../../goals/GoalRepository'
import { GoalService } from '../../goals/GoalService'
import { LocalGoalReader } from '../../goals/LocalGoalReader'
import { ReviewService } from '../../reviews/ReviewService'
import { ReadSourceSelector } from '../../sources/ReadSourceSelector'
import { SyncFixture } from '../../testing/syncFixtures'
import { OTHER_WORKSPACE_ID, WORKSPACE_ID } from '../../testing/testDatabase'
import { TestRemote } from '../../testing/testRemote'
import { createRemoteReaders } from './RemoteReadRepositories'

let remote: TestRemote
let fixture: SyncFixture
const onUnreadable = vi.fn()
beforeAll(async () => { remote = await TestRemote.create() })
afterAll(() => remote.dispose())
beforeEach(async () => {
  fixture = new SyncFixture(remote).connect()
  fixture.seed()
  await fixture.sync.run()
})
afterEach(async () => { fixture.sync.stop(); fixture.cleanUp(); await remote.reset() })

function services() {
  const { database, now } = fixture
  const local = { focus: fixture.sessions, goals: new LocalGoalReader(new GoalRepository(database), new GoalProgressRepository(database)), reviews: fixture.reviews, templates: fixture.templates }
  const sources = new ReadSourceSelector(local, createRemoteReaders(() => fixture.connection.getClient(), onUnreadable))
  const clock = (): Date => now
  return {
    sources,
    calendar: new FocusCalendarService(sources, fixture.workspaces, clock),
    dashboard: new FocusDashboardService(sources, clock),
    goals: new GoalService(database, fixture.goals, fixture.progress, sources, fixture.workspaces, undefined, clock),
    reviews: new ReviewService(database, fixture.reviews, fixture.goals, fixture.progress, sources, fixture.workspaces, undefined, clock),
  }
}

const withoutRefresh = (value: object): object => ({ ...value, refreshedAt: '' })

describe('Supabase readers', () => {
  it('return the same checklist, ticks, and progress', async () => {
    const { goals } = services()
    const goal = fixture.service.create(WORKSPACE_ID, goalDraft({ title: 'English', measure: 'checklist', checklist: [{ name: 'Grammar', weight: 60 }, { name: 'Speaking' }] }))
    fixture.service.setChecklistItem(WORKSPACE_ID, goal.id, goal.checklist![1]!.id, true)
    await fixture.sync.run()

    const period = { periodType: 'week', periodStart: '2026-12-14' } as const
    const remoteGoal = (await goals.list(WORKSPACE_ID, period, 'supabase')).find((candidate) => candidate.id === goal.id)
    expect(remoteGoal).toMatchObject({ checklist: goal.checklist, progress: { value: 40, doneItemIds: [goal.checklist![1]!.id] } })
    expect(await goals.listProgress(WORKSPACE_ID, goal.id, 'supabase')).toEqual(await goals.listProgress(WORKSPACE_ID, goal.id, 'local'))
  })

  it('return the same stages, percentages, and supporting goals', async () => {
    const { goals } = services()
    const stages = ['A1', 'A2', 'B1'].map((name) => ({ name, date: null }))
    const main = fixture.service.create(WORKSPACE_ID, goalDraft({ title: 'German', type: 'primary', measure: 'stages', stages }))
    const helper = fixture.service.create(WORKSPACE_ID, goalDraft({ title: 'Course', measure: 'percentage', parentGoalId: main.id }))
    fixture.service.addProgress(WORKSPACE_ID, main.id, { amount: 1, recordedOn: '2026-12-18' })
    for (const amount of [70, 30]) {
      fixture.service.addProgress(WORKSPACE_ID, helper.id, { amount, recordedOn: '2026-12-18' })
      fixture.now = new Date(fixture.now.getTime() + 1000)
    }
    expect(await fixture.sync.run()).toBe('completed')

    const period = { periodType: 'week' as const, periodStart: '2026-12-14' }
    const local = await goals.list(WORKSPACE_ID, period)
    expect(local.find((goal) => goal.id === main.id)?.linked.map((goal) => goal.progress.value)).toEqual([30])
    expect(await goals.list(WORKSPACE_ID, period, 'supabase')).toEqual(local)
  })

  it('return exactly what the local readers return', async () => {
    const { calendar, dashboard, goals, reviews, sources } = services()
    const range = { from: new Date(2026, 11, 1).toISOString(), to: new Date(2027, 0, 5).toISOString() }
    for (const workspaceId of [WORKSPACE_ID, OTHER_WORKSPACE_ID]) {
      const localRange = await calendar.getCalendarRange(workspaceId, range)
      expect(localRange.totals.focusSeconds).toBeGreaterThan(0)
      expect(withoutRefresh(await calendar.getCalendarRange(workspaceId, range, 'supabase'))).toEqual(withoutRefresh(localRange))
      expect(withoutRefresh(await dashboard.getMetrics(workspaceId, 30, 'supabase'))).toEqual(withoutRefresh(await dashboard.getMetrics(workspaceId, 30)))
      const current = await goals.listCurrent(workspaceId)
      expect(current.week.length).toBeGreaterThan(0)
      expect(await goals.listCurrent(workspaceId, 'supabase')).toEqual(current)
      for (const periodStart of ['2026-12-07', '2026-12-14']) {
        const period = { periodType: 'week' as const, periodStart }
        const local = await goals.list(workspaceId, period)
        expect(await goals.list(workspaceId, period, 'supabase')).toEqual(local)
        for (const goal of local) expect(await goals.listProgress(workspaceId, goal.id, 'supabase')).toEqual(await goals.listProgress(workspaceId, goal.id))
      }
      const deadlines = { from: '2026-12-01', to: '2027-01-01' }
      expect(await goals.listDeadlines(workspaceId, deadlines, 'supabase')).toEqual(await goals.listDeadlines(workspaceId, deadlines))
      for (const filter of [{ limit: 10 }, { periodType: 'week' as const, limit: 10 }, { periodType: 'month' as const, limit: 10 }, { from: '2026-12-07', to: '2026-12-14', limit: 10 }]) {
        expect((await reviews.listHistory(workspaceId, filter, 'supabase')).reviews).toEqual((await reviews.listHistory(workspaceId, filter)).reviews)
      }
      expect(await sources.for('supabase').templates.list(workspaceId)).toEqual(await sources.for('local').templates.list(workspaceId))
    }
    expect((await reviews.listHistory(WORKSPACE_ID, { limit: 10 }, 'supabase')).reviews).toHaveLength(1)
    expect(onUnreadable.mock.calls.every(([count]) => count === 0)).toBe(true)
  })

  it('hide deleted records', async () => {
    const { goals, sources } = services()
    for (const goal of (await goals.listCurrent(WORKSPACE_ID)).week) goals.delete(WORKSPACE_ID, goal.id)
    fixture.templates.delete(WORKSPACE_ID, (await sources.for('local').templates.list(WORKSPACE_ID))[0]!.id)
    await fixture.sync.run()
    expect((await goals.listCurrent(WORKSPACE_ID, 'supabase')).week).toEqual([])
    expect(await sources.for('supabase').templates.list(WORKSPACE_ID)).toEqual([])
  })

  it('skip invalid records and report them', async () => {
    await remote.admin(`UPDATE dayplan.task_templates SET tasks = '[{"content": ""}]'`)
    expect(await services().sources.for('supabase').templates.list(WORKSPACE_ID)).toEqual([])
    expect(onUnreadable).toHaveBeenLastCalledWith(1)
  })

  it('say when a workspace has no backup yet', async () => {
    const { calendar, goals } = services()
    const created = fixture.workspaces.createWorkspace('Brand new')
    await expect(goals.listCurrent(created.id, 'supabase')).rejects.toThrow('hasn’t been backed up yet')
    await remote.reset()
    await expect(calendar.getCalendarRange(WORKSPACE_ID, { from: new Date(2026, 11, 1).toISOString(), to: new Date(2026, 11, 2).toISOString() }, 'supabase')).rejects.toThrow('hasn’t been backed up yet')
  })

  it('cannot write', async () => {
    const attempt = fixture.connection.getClient().transaction((transaction) => transaction.query('DELETE FROM dayplan.goals'), { readOnly: true })
    await expect(attempt).rejects.toMatchObject({ code: 'storage_full' })
    expect((await remote.admin<{ count: number }>('SELECT COUNT(*)::integer AS count FROM dayplan.goals'))[0]!.count).toBeGreaterThan(0)
  })
})
