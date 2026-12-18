import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { GoalFixture, goalDraft } from '../testing/goalFixtures'
import { OTHER_WORKSPACE_ID, WORKSPACE_ID } from '../testing/testDatabase'

let fixture: GoalFixture
beforeEach(() => { fixture = new GoalFixture() })
afterEach(() => fixture.cleanUp())

const log = (goalId: string, amount: number, recordedOn = '2026-12-18') => fixture.service.addProgress(WORKSPACE_ID, goalId, { amount, recordedOn })

describe('GoalService', () => {
  it('creates goals and lists the current week, month, and year in order', async () => {
    const { service } = fixture
    service.create(WORKSPACE_ID, goalDraft({ title: 'Low', priority: 1 }))
    service.create(WORKSPACE_ID, goalDraft({ title: 'Urgent late', priority: 4, deadline: '2026-12-20' }))
    service.create(WORKSPACE_ID, goalDraft({ title: 'Urgent soon', priority: 4, deadline: '2026-12-19' }))
    service.create(WORKSPACE_ID, goalDraft({ title: 'Month', periodType: 'month' }))
    service.create(WORKSPACE_ID, goalDraft({ title: 'Year', periodType: 'year' }))
    service.create(WORKSPACE_ID, goalDraft({ title: 'Next week', periodStart: '2026-12-21' }))
    service.create(OTHER_WORKSPACE_ID, goalDraft({ title: 'Elsewhere' }))

    const current = await service.listCurrent(WORKSPACE_ID)
    expect(current.week.map((goal) => goal.title)).toEqual(['Urgent soon', 'Urgent late', 'Low'])
    expect(current.month.map((goal) => goal.title)).toEqual(['Month'])
    expect(current.year.map((goal) => goal.title)).toEqual(['Year'])
    expect((await service.list(WORKSPACE_ID, { periodType: 'week', periodStart: '2026-12-21' })).map((goal) => goal.title)).toEqual(['Next week'])
    expect(fixture.onChange).toHaveBeenCalledTimes(7)
  })

  it('completes a goal when progress reaches the target and reopens it when an entry is removed', async () => {
    const goal = fixture.service.create(WORKSPACE_ID, goalDraft({ targetValue: 0.3 }))
    expect(log(goal.id, 0.1)).toMatchObject({ status: 'active', completedAt: null, progress: { value: 0.1 } })
    const done = log(goal.id, 0.2, '2026-12-17')
    expect(done).toMatchObject({ status: 'completed', completedAt: fixture.now.toISOString(), progress: { value: 0.3, percent: 100, remaining: 0 } })

    const [latest] = await fixture.service.listProgress(WORKSPACE_ID, goal.id)
    expect(latest).toMatchObject({ amount: 0.1, recordedOn: '2026-12-18' })
    expect(fixture.service.removeProgress(WORKSPACE_ID, goal.id, latest!.id)).toMatchObject({ status: 'active', completedAt: null, progress: { value: 0.2 } })
    expect(() => fixture.service.removeProgress(WORKSPACE_ID, goal.id, latest!.id)).toThrow('could not be found')
  })

  it('recomputes the status when the target changes', () => {
    const goal = fixture.service.create(WORKSPACE_ID, goalDraft())
    log(goal.id, 3)
    expect(fixture.service.update(WORKSPACE_ID, goal.id, goalDraft({ targetValue: 3 })).status).toBe('completed')
    expect(fixture.service.update(WORKSPACE_ID, goal.id, goalDraft({ targetValue: 5 })).status).toBe('active')
  })

  it('accepts progress only inside the period and not after today', () => {
    const goal = fixture.service.create(WORKSPACE_ID, goalDraft())
    expect(() => log(goal.id, 1, '2026-12-19')).toThrow('future date')
    expect(() => log(goal.id, 1, '2026-12-13')).toThrow('inside the goal’s week')
    expect(() => log(goal.id, 0)).toThrow('more than 0')
    expect(fixture.progress.totalByGoal(goal.id)).toBe(0)
  })

  it('creates goals only for the current or a later period', () => {
    expect(() => fixture.service.create(WORKSPACE_ID, goalDraft({ periodStart: '2026-12-07' }))).toThrow('current week or a later one')
    expect(() => fixture.service.create(WORKSPACE_ID, goalDraft({ unit: '' }))).toThrow('Add a unit')
    expect(() => fixture.service.create(WORKSPACE_ID, goalDraft({ targetValue: 0 }))).toThrow('more than 0')
  })

  it('still edits an unreviewed goal after its period ended', () => {
    const goal = fixture.service.create(WORKSPACE_ID, goalDraft())
    fixture.now = new Date(2026, 11, 22)
    expect(fixture.service.update(WORKSPACE_ID, goal.id, goalDraft({ title: 'Renamed' })).title).toBe('Renamed')
    expect(log(goal.id, 1, '2026-12-20').progress.value).toBe(1)
  })

  it('checks parent goals', () => {
    const { service } = fixture
    const month = service.create(WORKSPACE_ID, goalDraft({ periodType: 'month' }))
    const otherWorkspaceMonth = service.create(OTHER_WORKSPACE_ID, goalDraft({ periodType: 'month' }))
    expect(service.create(WORKSPACE_ID, goalDraft({ parentGoalId: month.id })).parentGoalId).toBe(month.id)
    expect(() => service.create(WORKSPACE_ID, goalDraft({ parentGoalId: otherWorkspaceMonth.id }))).toThrow('could not be found')
    expect(() => service.create(WORKSPACE_ID, goalDraft({ periodType: 'year', parentGoalId: month.id }))).toThrow('yearly goal')
    expect(() => service.create(WORKSPACE_ID, goalDraft({ periodStart: '2027-01-04', parentGoalId: month.id }))).toThrow('longer period')
    expect(() => service.update(WORKSPACE_ID, month.id, goalDraft({ periodType: 'month', parentGoalId: month.id }))).toThrow('could not be found')
  })

  it('keeps the period once there is progress or a linked goal', () => {
    const { service } = fixture
    const month = service.create(WORKSPACE_ID, goalDraft({ periodType: 'month' }))
    service.create(WORKSPACE_ID, goalDraft({ parentGoalId: month.id }))
    expect(() => service.update(WORKSPACE_ID, month.id, goalDraft({ periodType: 'month', periodStart: '2027-01-01' }))).toThrow('period can’t change')
    const free = service.create(WORKSPACE_ID, goalDraft())
    expect(service.update(WORKSPACE_ID, free.id, goalDraft({ periodStart: '2026-12-21' })).periodStart).toBe('2026-12-21')
  })

  it('soft-deletes a goal with its progress and unlinks its children', async () => {
    const { service, database } = fixture
    const month = service.create(WORKSPACE_ID, goalDraft({ periodType: 'month' }))
    const week = service.create(WORKSPACE_ID, goalDraft({ parentGoalId: month.id }))
    log(month.id, 1)
    log(month.id, 2)
    service.delete(WORKSPACE_ID, month.id)

    expect((await service.listCurrent(WORKSPACE_ID)).month).toEqual([])
    expect(await service.listProgress(WORKSPACE_ID, month.id)).toEqual([])
    expect((await service.listCurrent(WORKSPACE_ID)).week[0]).toMatchObject({ id: week.id, parentGoalId: null })
    expect(() => log(month.id, 1)).toThrow('could not be found')
    expect(database.prepare('SELECT COUNT(*) AS count FROM goals WHERE id = ? AND deleted_at IS NOT NULL').get(month.id)).toEqual({ count: 1 })
    expect(database.prepare('SELECT COUNT(*) AS count FROM goal_progress_entries WHERE goal_id = ? AND deleted_at IS NOT NULL').get(month.id)).toEqual({ count: 2 })
  })

  it('locks reviewed goals', () => {
    const { service, database } = fixture
    const goal = service.create(WORKSPACE_ID, goalDraft())
    log(goal.id, 1)
    const entryId = fixture.progress.listByGoal(goal.id)[0]!.id
    database.prepare('UPDATE goals SET reviewed_at = ? WHERE id = ?').run(fixture.now.toISOString(), goal.id)
    for (const change of [() => service.update(WORKSPACE_ID, goal.id, goalDraft()), () => service.delete(WORKSPACE_ID, goal.id), () => log(goal.id, 1), () => service.removeProgress(WORKSPACE_ID, goal.id, entryId)]) {
      expect(change).toThrow('was reviewed')
    }
  })

  it('keeps workspaces apart and rejects archived ones', async () => {
    const { service, workspaces } = fixture
    const goal = service.create(WORKSPACE_ID, goalDraft())
    expect(() => service.addProgress(OTHER_WORKSPACE_ID, goal.id, { amount: 1, recordedOn: '2026-12-18' })).toThrow('could not be found')
    expect(() => service.delete(OTHER_WORKSPACE_ID, goal.id)).toThrow('could not be found')
    expect(await service.listProgress(OTHER_WORKSPACE_ID, goal.id)).toEqual([])
    workspaces.archiveWorkspace(OTHER_WORKSPACE_ID)
    expect(() => service.create(OTHER_WORKSPACE_ID, goalDraft())).toThrow('archived')
    await expect(service.listCurrent(OTHER_WORKSPACE_ID)).rejects.toThrow('archived')
  })

  it('lists goals by deadline for the calendar', async () => {
    fixture.service.create(WORKSPACE_ID, goalDraft({ title: 'Inside', deadline: '2026-12-18' }))
    fixture.service.create(WORKSPACE_ID, goalDraft({ title: 'After', deadline: '2026-12-21' }))
    const goals = await fixture.service.listDeadlines(WORKSPACE_ID, { from: '2026-12-14', to: '2026-12-21' })
    expect(goals.map((goal) => goal.title)).toEqual(['Inside'])
  })

  it('always moves the change time forward', () => {
    const goal = fixture.service.create(WORKSPACE_ID, goalDraft())
    const first = fixture.service.update(WORKSPACE_ID, goal.id, goalDraft({ title: 'One' }))
    fixture.now = new Date(fixture.now.getTime() - 3_600_000)
    const second = fixture.service.update(WORKSPACE_ID, goal.id, goalDraft({ title: 'Two' }))
    expect(first.updatedAt > goal.updatedAt).toBe(true)
    expect(second.updatedAt > first.updatedAt).toBe(true)
  })
})
