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
    service.create(WORKSPACE_ID, goalDraft({ title: 'Secondary' }))
    service.create(WORKSPACE_ID, goalDraft({ title: 'Primary late', type: 'primary', deadline: '2026-12-20' }))
    service.create(WORKSPACE_ID, goalDraft({ title: 'Primary soon', type: 'primary', deadline: '2026-12-19' }))
    service.create(WORKSPACE_ID, goalDraft({ title: 'Month', periodType: 'month' }))
    service.create(WORKSPACE_ID, goalDraft({ title: 'Year', periodType: 'year' }))
    service.create(WORKSPACE_ID, goalDraft({ title: 'Next week', periodStart: '2026-12-21' }))
    service.create(OTHER_WORKSPACE_ID, goalDraft({ title: 'Elsewhere' }))

    const current = await service.listCurrent(WORKSPACE_ID)
    expect(current.week.map((goal) => goal.title)).toEqual(['Primary soon', 'Primary late', 'Secondary'])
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

  it('accepts what is already done before the period starts', () => {
    const goal = fixture.service.create(WORKSPACE_ID, goalDraft({ periodStart: '2026-12-21' }))
    expect(log(goal.id, 2).progress.value).toBe(2)
    expect(() => log(goal.id, 1, '2026-12-21')).toThrow('future date')
  })

  it('accepts progress only inside the period and not after today', () => {
    const goal = fixture.service.create(WORKSPACE_ID, goalDraft())
    expect(() => log(goal.id, 1, '2026-12-19')).toThrow('future date')
    expect(() => log(goal.id, 1, '2026-12-13')).toThrow('inside the goal’s week')
    expect(() => log(goal.id, 0)).toThrow('more than 0')
    expect(fixture.progress.valueByGoal(goal.id)).toBe(0)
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
    expect(() => service.create(WORKSPACE_ID, goalDraft({ periodType: 'year', parentGoalId: month.id }))).toThrow('longer one that covers it')
    expect(() => service.create(WORKSPACE_ID, goalDraft({ periodStart: '2027-01-04', parentGoalId: month.id }))).toThrow('longer one that covers it')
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

  it('takes the latest value for a percentage goal, up or down', () => {
    const goal = fixture.service.create(WORKSPACE_ID, goalDraft({ measure: 'percentage' }))
    expect(log(goal.id, 60, '2026-12-16').progress).toMatchObject({ value: 60, percent: 60 })
    fixture.now = new Date(fixture.now.getTime() + 1000)
    expect(log(goal.id, 40).progress.value).toBe(40)
    expect(log(goal.id, 90, '2026-12-15').progress.value).toBe(40)
    expect(() => log(goal.id, 101)).toThrow('from 1 to 100')
    fixture.now = new Date(fixture.now.getTime() + 1000)
    expect(log(goal.id, 100)).toMatchObject({ status: 'completed' })
    expect(() => fixture.service.update(WORKSPACE_ID, goal.id, goalDraft())).toThrow('how it’s measured can’t change')
  })

  it('moves through stages and protects the ones already reached', () => {
    const stages = (...names: string[]) => goalDraft({ measure: 'stages', stages: names.map((name) => ({ name, date: null })) })
    const goal = fixture.service.create(WORKSPACE_ID, stages('A1', 'A2', 'B1'))
    expect(() => log(goal.id, 3)).toThrow('Choose one of this goal’s stages')
    expect(() => log(goal.id, 1.5)).toThrow('Choose one of this goal’s stages')
    expect(log(goal.id, 1)).toMatchObject({ status: 'active', progress: { value: 1, percent: 50 } })
    expect(() => fixture.service.update(WORKSPACE_ID, goal.id, stages('A0', 'A2', 'B1'))).toThrow('already reached')
    expect(fixture.service.update(WORKSPACE_ID, goal.id, stages('A1', 'A2', 'B2', 'C1'))).toMatchObject({ targetValue: 3, status: 'active' })
    fixture.now = new Date(fixture.now.getTime() + 1000)
    expect(log(goal.id, 3).status).toBe('completed')
  })

  it('lists supporting goals under their main goal without changing its progress', async () => {
    const { service } = fixture
    const main = service.create(WORKSPACE_ID, goalDraft({ type: 'primary', periodType: 'month' }))
    const sameMonth = service.create(WORKSPACE_ID, goalDraft({ title: 'Same month', periodType: 'month', parentGoalId: main.id }))
    const week = service.create(WORKSPACE_ID, goalDraft({ title: 'A week', parentGoalId: main.id, targetValue: 1 }))
    log(week.id, 1)
    const month = await service.list(WORKSPACE_ID, { periodType: 'month', periodStart: '2026-12-01' })
    const listed = month.find((goal) => goal.id === main.id)!
    expect(listed.linked.map((goal) => [goal.title, goal.status])).toEqual([['Same month', 'active'], ['A week', 'completed']])
    expect(listed.progress.value).toBe(0)
    expect(month.find((goal) => goal.id === sameMonth.id)?.parentTitle).toBe(main.title)
  })

  it('lets weekly goals follow monthly ones, which follow yearly ones', async () => {
    const { service } = fixture
    const year = service.create(WORKSPACE_ID, goalDraft({ title: 'Year', periodType: 'year' }))
    const month = service.create(WORKSPACE_ID, goalDraft({ title: 'Month', type: 'primary', periodType: 'month', parentGoalId: year.id }))
    const week = service.create(WORKSPACE_ID, goalDraft({ title: 'Week', type: 'secondary', parentGoalId: month.id }))
    expect(month).toMatchObject({ type: 'primary', parentGoalId: year.id, parentTitle: 'Year' })
    expect(week).toMatchObject({ type: 'secondary', parentGoalId: month.id, parentTitle: 'Month' })
    const [listed] = await service.list(WORKSPACE_ID, { periodType: 'year', periodStart: '2026-01-01' })
    expect(listed!.linked.map((goal) => goal.title)).toEqual(['Month'])
    expect(() => service.create(WORKSPACE_ID, goalDraft({ type: 'secondary', parentGoalId: week.id }))).toThrow('longer period')
    expect(service.update(WORKSPACE_ID, week.id, goalDraft({ type: 'secondary', parentGoalId: null }))).toMatchObject({ parentGoalId: null })
    service.delete(WORKSPACE_ID, year.id)
    expect(service.get(WORKSPACE_ID, month.id)).toMatchObject({ type: 'primary', parentGoalId: null })
  })

  it('allows only a supporting goal to help a goal in the same period', () => {
    const { service } = fixture
    const main = service.create(WORKSPACE_ID, goalDraft())
    const helper = service.create(WORKSPACE_ID, goalDraft({ parentGoalId: main.id }))
    expect(() => service.create(WORKSPACE_ID, goalDraft({ type: 'supporting' }))).toThrow('Choose the goal this one supports')
    expect(() => service.create(WORKSPACE_ID, goalDraft({ type: 'primary', parentGoalId: main.id }))).toThrow('longer period')
    expect(() => service.create(WORKSPACE_ID, goalDraft({ parentGoalId: helper.id }))).toThrow('primary or secondary goal to follow')
    const other = service.create(WORKSPACE_ID, goalDraft())
    expect(() => service.update(WORKSPACE_ID, main.id, goalDraft({ parentGoalId: other.id }))).toThrow('has goals following it')
    service.delete(WORKSPACE_ID, main.id)
    expect(service.get(WORKSPACE_ID, helper.id)).toMatchObject({ type: 'secondary', parentGoalId: null })
  })
})

describe('checklist goals', () => {
  const create = (changes = {}) => fixture.service.create(WORKSPACE_ID, goalDraft({
    title: 'English', measure: 'checklist', checklist: [{ name: 'Grammar', weight: 50 }, { name: 'Speaking' }, { name: 'Writing' }], ...changes,
  }))
  const tick = (goalId: string, itemId: string, done = true) => fixture.service.setChecklistItem(WORKSPACE_ID, goalId, itemId, done)

  it('adds each ticked item’s share and completes when all are ticked', async () => {
    const goal = create()
    const [grammar, speaking, writing] = goal.checklist!.map((item) => item.id) as [string, string, string]
    expect(tick(goal.id, grammar)).toMatchObject({ status: 'active', progress: { value: 50, percent: 50, doneItemIds: [grammar] } })
    tick(goal.id, grammar)
    expect(await fixture.service.listProgress(WORKSPACE_ID, goal.id)).toMatchObject([{ itemId: grammar, amount: 50, recordedOn: '2026-12-18' }])
    tick(goal.id, writing)
    expect(tick(goal.id, speaking)).toMatchObject({ status: 'completed', progress: { value: 100 } })
    expect(tick(goal.id, speaking, false)).toMatchObject({ status: 'active', completedAt: null, progress: { value: 75 } })
    expect(() => tick(goal.id, goal.id)).toThrow('could not be found')
  })

  it('recalculates when weights change and drops the ticks of removed items', async () => {
    const goal = create()
    const [grammar, speaking] = goal.checklist!
    tick(goal.id, grammar!.id)
    tick(goal.id, speaking!.id)

    const reweighted = fixture.service.update(WORKSPACE_ID, goal.id, goalDraft({ title: 'English', measure: 'checklist', checklist: [{ id: grammar!.id, name: 'Grammar rules', weight: 20 }, { name: 'speaking', weight: 80 }] }))
    expect(reweighted).toMatchObject({ status: 'completed', checklist: [{ id: grammar!.id }, { id: speaking!.id }], progress: { value: 100 } })

    const removed = fixture.service.update(WORKSPACE_ID, goal.id, goalDraft({ title: 'English', measure: 'checklist', checklist: [{ id: grammar!.id, name: 'Grammar' }, { name: 'Reading' }] }))
    expect(removed).toMatchObject({ status: 'active', progress: { value: 50, doneItemIds: [grammar!.id] } })
    expect(await fixture.service.listProgress(WORKSPACE_ID, goal.id)).toHaveLength(1)
    expect(() => fixture.service.update(WORKSPACE_ID, goal.id, goalDraft())).toThrow('how it’s measured can’t change')
  })

  it('unticks an item when its entry is removed, and takes no typed progress', async () => {
    const goal = create()
    tick(goal.id, goal.checklist![0]!.id)
    const [entry] = await fixture.service.listProgress(WORKSPACE_ID, goal.id)
    expect(fixture.service.removeProgress(WORKSPACE_ID, goal.id, entry!.id).progress).toMatchObject({ value: 0, doneItemIds: [] })
    expect(() => log(goal.id, 10)).toThrow('Tick an item')
  })

  it('dates a tick inside the period once it has ended', async () => {
    const goal = create()
    fixture.now = new Date(2026, 11, 22)
    tick(goal.id, goal.checklist![0]!.id)
    expect(await fixture.service.listProgress(WORKSPACE_ID, goal.id)).toMatchObject([{ recordedOn: '2026-12-20' }])
  })
})
