import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { GoalDraft, ReviewItemInput } from '../../shared/domain'
import { startOfLocalDay } from '../../shared/period'
import { GoalFixture, goalDraft } from '../testing/goalFixtures'
import { OTHER_WORKSPACE_ID, WORKSPACE_ID } from '../testing/testDatabase'

let fixture: GoalFixture
beforeEach(() => { fixture = new GoalFixture() })
afterEach(() => fixture.cleanUp())

/** Creates a goal while its period is current, then optionally logs progress on its first day. */
function pastGoal(changes: Partial<GoalDraft>, progress = 0, workspaceId = WORKSPACE_ID) {
  const draft = goalDraft(changes)
  const later = fixture.now
  fixture.now = new Date(startOfLocalDay(draft.periodStart).getTime() + 12 * 3_600_000)
  const goal = fixture.service.create(workspaceId, draft)
  if (progress) fixture.service.addProgress(workspaceId, goal.id, { amount: progress, recordedOn: draft.periodStart })
  fixture.now = later
  return goal
}
const due = () => fixture.reviewService.getDueReviews(WORKSPACE_ID).map((review) => `${review.periodType} ${review.periodStart} ${review.goalsCompleted}/${review.goalsTotal}`)
const done = (goalId: string): ReviewItemInput => ({ goalId, outcome: 'done', nextAction: null })
const notDone = (goalId: string, nextAction: 'carry' | 'drop'): ReviewItemInput => ({ goalId, outcome: 'not_done', nextAction })

describe('due reviews', () => {
  it('become due at midnight after Sunday', () => {
    pastGoal({ periodStart: '2026-12-14' }, 4)
    pastGoal({ periodStart: '2026-12-14' })
    fixture.now = new Date(2026, 11, 20, 23, 59, 59)
    expect(due()).toEqual([])
    fixture.now = new Date(2026, 11, 21, 0, 0, 0)
    expect(due()).toEqual(['week 2026-12-14 1/2'])
  })

  it('offer a week and a month that end together in that order, then the year', () => {
    fixture.now = new Date(2026, 4, 31, 12)
    pastGoal({ periodStart: '2026-05-25' })
    pastGoal({ periodType: 'month', periodStart: '2026-05-01' })
    fixture.now = new Date(2026, 5, 1, 8)
    expect(due()).toEqual(['week 2026-05-25 0/1', 'month 2026-05-01 0/1'])
  })

  it('handle a year that ends in the middle of a week', () => {
    pastGoal({ periodType: 'year' })
    pastGoal({ periodType: 'month' })
    pastGoal({ periodStart: '2026-12-28' })
    fixture.now = new Date(2027, 0, 1, 8)
    expect(due()).toEqual(['month 2026-12-01 0/1', 'year 2026-01-01 0/1'])
    fixture.now = new Date(2027, 0, 4, 8)
    expect(due()).toEqual(['week 2026-12-28 0/1', 'month 2026-12-01 0/1', 'year 2026-01-01 0/1'])
  })

  it('look back 4 weeks, 3 months, and 1 year, and keep older periods in the history', async () => {
    for (const periodStart of ['2026-11-09', '2026-11-16', '2026-11-23', '2026-11-30', '2026-12-07', '2026-12-14']) pastGoal({ periodStart })
    for (const periodStart of ['2026-08-01', '2026-09-01', '2026-10-01', '2026-11-01']) pastGoal({ periodType: 'month', periodStart })
    for (const periodStart of ['2024-01-01', '2025-01-01']) pastGoal({ periodType: 'year', periodStart })
    expect(due()).toEqual([
      'week 2026-11-16 0/1', 'week 2026-11-23 0/1', 'week 2026-11-30 0/1', 'week 2026-12-07 0/1',
      'month 2026-09-01 0/1', 'month 2026-10-01 0/1', 'month 2026-11-01 0/1',
      'year 2025-01-01 0/1',
    ])
    const history = await fixture.reviewService.listHistory(WORKSPACE_ID, { periodType: 'week', limit: 10 })
    expect(history.pending.map((review) => review.periodStart)).toEqual(['2026-12-07', '2026-11-30', '2026-11-23', '2026-11-16', '2026-11-09'])
  })

  it('ignore periods without goals, deleted goals, and other workspaces', () => {
    const goal = pastGoal({ periodStart: '2026-12-07' })
    pastGoal({ periodStart: '2026-12-07' }, 0, OTHER_WORKSPACE_ID)
    fixture.service.delete(WORKSPACE_ID, goal.id)
    expect(due()).toEqual([])
  })
})

describe('completing a review', () => {
  it('suggests Done for goals that reached their target', () => {
    const reached = pastGoal({ periodStart: '2026-12-07', type: 'secondary' }, 4)
    const short = pastGoal({ periodStart: '2026-12-07', type: 'primary' }, 3)
    const draft = fixture.reviewService.getReviewDraft(WORKSPACE_ID, 'week', '2026-12-07')
    expect(draft.periodEnd).toBe('2026-12-14')
    expect(draft.goals.map(({ goal, suggestedOutcome }) => [goal.id, suggestedOutcome, goal.progress.value])).toEqual([[short.id, 'not_done', 3], [reached.id, 'done', 4]])
  })

  it('saves the score, locks goals, and carries the rest into the next period', async () => {
    const month = pastGoal({ periodType: 'month' })
    const finished = pastGoal({ periodStart: '2026-12-07', title: 'Finished' }, 4)
    const byHand = pastGoal({ periodStart: '2026-12-07', title: 'By hand' }, 1)
    const carried = pastGoal({ periodStart: '2026-12-07', title: 'Carried', targetValue: 10.5, unit: 'hours', parentGoalId: month.id }, 3.2)
    const missed = pastGoal({ periodStart: '2026-12-07', title: 'Missed' }, 1)
    const dropped = pastGoal({ periodStart: '2026-12-07', title: 'Dropped' })

    const review = fixture.reviewService.completeReview(WORKSPACE_ID, {
      periodType: 'week', periodStart: '2026-12-07',
      items: [done(finished.id), done(byHand.id), notDone(carried.id, 'carry'), notDone(missed.id, 'drop'), notDone(dropped.id, 'drop')],
    })
    expect(review).toMatchObject({ goalsTotal: 5, goalsCompleted: 2, periodStart: '2026-12-07', periodEnd: '2026-12-14' })

    const goals = await fixture.service.list(WORKSPACE_ID, { periodType: 'week', periodStart: '2026-12-07' })
    expect(Object.fromEntries(goals.map((goal) => [goal.title, goal.status]))).toEqual({ Finished: 'completed', 'By hand': 'completed', Carried: 'carried', Missed: 'missed', Dropped: 'dropped' })
    expect(goals.every((goal) => goal.reviewedAt === fixture.now.toISOString())).toBe(true)
    expect(goals.find((goal) => goal.title === 'By hand')?.completedAt).toBe(fixture.now.toISOString())

    const [next, ...others] = await fixture.service.list(WORKSPACE_ID, { periodType: 'week', periodStart: '2026-12-14' })
    expect(others).toEqual([])
    expect(next).toMatchObject({ title: 'Carried', unit: 'hours', type: 'supporting', targetValue: 7.3, deadline: '2026-12-20', status: 'active', parentGoalId: month.id, carriedFromGoalId: carried.id, reviewedAt: null })
    expect(next?.progress.value).toBe(0)

    const items = fixture.database.prepare('SELECT goal_id, final_value, target_value, outcome, next_action, carried_goal_id FROM period_review_items WHERE goal_id = ?').get(carried.id)
    expect(items).toEqual({ goal_id: carried.id, final_value: 3.2, target_value: 10.5, outcome: 'not_done', next_action: 'carry', carried_goal_id: next!.id })
    expect(due()).toEqual([])
    expect(await fixture.reviewService.listHistory(WORKSPACE_ID, { periodType: 'week', limit: 5 })).toEqual({ reviews: [review], pending: [] })
    expect(() => fixture.service.delete(WORKSPACE_ID, finished.id)).toThrow('was reviewed')
  })

  it('keeps a carried target above zero and unlinks a parent that no longer covers it', async () => {
    const year = pastGoal({ periodType: 'year' })
    const month = pastGoal({ periodType: 'month', parentGoalId: year.id }, 9)
    fixture.now = new Date(2027, 0, 2, 9)
    fixture.reviewService.completeReview(WORKSPACE_ID, { periodType: 'month', periodStart: '2026-12-01', items: [notDone(month.id, 'carry')] })
    const [next] = await fixture.service.list(WORKSPACE_ID, { periodType: 'month', periodStart: '2027-01-01' })
    expect(next).toMatchObject({ targetValue: 0.01, parentGoalId: null, deadline: '2027-01-31' })
  })

  it('carries past a period that was already reviewed', async () => {
    const older = pastGoal({ periodStart: '2026-11-30' })
    const newer = pastGoal({ periodStart: '2026-12-07' }, 4)
    fixture.reviewService.completeReview(WORKSPACE_ID, { periodType: 'week', periodStart: '2026-12-07', items: [done(newer.id)] })
    fixture.reviewService.completeReview(WORKSPACE_ID, { periodType: 'week', periodStart: '2026-11-30', items: [notDone(older.id, 'carry')] })
    expect((await fixture.service.list(WORKSPACE_ID, { periodType: 'week', periodStart: '2026-12-14' })).map((goal) => goal.carriedFromGoalId)).toEqual([older.id])
  })

  it('rejects missing, duplicate, or unknown goals and missing choices without saving anything', () => {
    const first = pastGoal({ periodStart: '2026-12-07' }, 4)
    const second = pastGoal({ periodStart: '2026-12-07' })
    const complete = (items: unknown[]) => () => fixture.reviewService.completeReview(WORKSPACE_ID, { periodType: 'week', periodStart: '2026-12-07', items: items as ReviewItemInput[] })
    expect(complete([done(first.id)])).toThrow('changed')
    expect(complete([done(first.id), done(first.id)])).toThrow('changed')
    expect(complete([done(first.id), done('00000000-0000-4000-8000-0000000000ff')])).toThrow('changed')
    expect(complete([done(first.id), { goalId: second.id, outcome: 'not_done', nextAction: null }])).toThrow('Choose Carry or Drop')
    expect(complete([{ goalId: first.id, outcome: 'done', nextAction: 'drop' }, done(second.id)])).toThrow('can’t be carried or dropped')
    expect(fixture.database.prepare('SELECT (SELECT COUNT(*) FROM period_reviews) + (SELECT COUNT(*) FROM goals WHERE reviewed_at IS NOT NULL) AS count').get()).toEqual({ count: 0 })
  })

  it('rejects a second review, a period that has not ended, and an empty period', () => {
    const goal = pastGoal({ periodStart: '2026-12-07' }, 4)
    const input = { periodType: 'week' as const, periodStart: '2026-12-07', items: [done(goal.id)] }
    fixture.reviewService.completeReview(WORKSPACE_ID, input)
    expect(() => fixture.reviewService.completeReview(WORKSPACE_ID, input)).toThrow('already been reviewed')
    expect(() => fixture.reviewService.getReviewDraft(WORKSPACE_ID, 'week', '2026-12-14')).toThrow('hasn’t ended')
    expect(() => fixture.reviewService.getReviewDraft(WORKSPACE_ID, 'week', '2026-11-30')).toThrow('no goals')
    expect(() => fixture.reviewService.getReviewDraft(WORKSPACE_ID, 'week', '2026-12-08')).toThrow('valid period')
  })

  it('finds reviews that overlap a calendar range', async () => {
    const week = pastGoal({ periodStart: '2026-11-30' }, 4)
    fixture.reviewService.completeReview(WORKSPACE_ID, { periodType: 'week', periodStart: '2026-11-30', items: [done(week.id)] })
    const inRange = async (from: string, to: string) => (await fixture.reviewService.listHistory(WORKSPACE_ID, { from, to, limit: 10 })).reviews.length
    expect(await inRange('2026-12-01', '2027-01-01')).toBe(1)
    expect(await inRange('2026-12-07', '2027-01-01')).toBe(0)
  })
})

describe('reviewing goal types and measures', () => {
  const complete = (periodType: 'week' | 'month', periodStart: string, items: ReviewItemInput[]) =>
    fixture.reviewService.completeReview(WORKSPACE_ID, { periodType, periodStart, items })
  const nextWeek = () => fixture.service.list(WORKSPACE_ID, { periodType: 'week', periodStart: '2026-12-14' })

  it('never drops a primary goal', () => {
    const goal = pastGoal({ periodStart: '2026-12-07', type: 'primary' })
    expect(() => complete('week', '2026-12-07', [notDone(goal.id, 'drop')])).toThrow('done or carried over')
    expect(complete('week', '2026-12-07', [notDone(goal.id, 'carry')]).goalsTotal).toBe(1)
  })

  it('continues percentage and stages goals where they stopped', async () => {
    const percentage = pastGoal({ periodStart: '2026-12-07', title: 'Course', measure: 'percentage' }, 40)
    const stages = pastGoal({ periodStart: '2026-12-07', title: 'German', measure: 'stages', stages: ['A1', 'A2', 'B1', 'B2'].map((name) => ({ name, date: null })) }, 2)
    complete('week', '2026-12-07', [notDone(percentage.id, 'carry'), notDone(stages.id, 'carry')])
    const carried = Object.fromEntries((await nextWeek()).map((goal) => [goal.title, goal]))
    expect(carried.Course).toMatchObject({ targetValue: 100, progress: { value: 40 } })
    expect(carried.German).toMatchObject({ targetValue: 1, stages: [{ name: 'B1' }, { name: 'B2' }], progress: { value: 0 } })
  })

  it('keeps a supporting goal with its main goal when both are carried', async () => {
    const main = pastGoal({ periodStart: '2026-12-07', title: 'Main', type: 'primary' })
    const helper = pastGoal({ periodStart: '2026-12-07', title: 'Helper', parentGoalId: main.id })
    complete('week', '2026-12-07', [notDone(helper.id, 'carry'), notDone(main.id, 'carry')])
    const [nextMain, nextHelper] = await nextWeek()
    expect(nextHelper).toMatchObject({ title: 'Helper', type: 'supporting', parentGoalId: nextMain!.id })
    expect(nextMain!.linked.map((goal) => goal.id)).toEqual([nextHelper!.id])
  })

  it('makes supporting goals secondary when their main goal is let go', async () => {
    const main = pastGoal({ periodType: 'month', periodStart: '2026-12-01' })
    fixture.now = new Date(2026, 11, 29)
    const later = fixture.service.create(WORKSPACE_ID, goalDraft({ periodStart: '2026-12-28', parentGoalId: main.id }))
    fixture.now = new Date(2027, 0, 2)
    complete('month', '2026-12-01', [notDone(main.id, 'drop')])
    expect(fixture.service.get(WORKSPACE_ID, later.id)).toMatchObject({ type: 'secondary', parentGoalId: null })
  })

  it('moves a supporting goal to the carried main goal where it still covers it', () => {
    const main = pastGoal({ periodType: 'month', periodStart: '2026-12-01' })
    fixture.now = new Date(2026, 11, 29)
    const later = fixture.service.create(WORKSPACE_ID, goalDraft({ periodStart: '2026-12-28', parentGoalId: main.id }))
    fixture.now = new Date(2027, 0, 2)
    complete('month', '2026-12-01', [notDone(main.id, 'carry')])
    const moved = fixture.service.get(WORKSPACE_ID, later.id)
    expect(moved.type).toBe('supporting')
    expect(fixture.service.get(WORKSPACE_ID, moved.parentGoalId!)).toMatchObject({ periodStart: '2027-01-01', carriedFromGoalId: main.id })
  })

  it('keeps the yearly goal a carried monthly goal follows', () => {
    fixture.now = new Date(2026, 11, 2)
    const year = fixture.service.create(WORKSPACE_ID, goalDraft({ periodType: 'year' }))
    const month = fixture.service.create(WORKSPACE_ID, goalDraft({ type: 'secondary', periodType: 'month', periodStart: '2026-12-01', parentGoalId: year.id }))
    const week = fixture.service.create(WORKSPACE_ID, goalDraft({ type: 'secondary', periodStart: '2026-12-28', parentGoalId: month.id }))
    fixture.now = new Date(2027, 0, 2)
    const review = complete('month', '2026-12-01', [notDone(month.id, 'carry')])
    expect(review.goalsTotal).toBe(1)
    // The year is over for the January copy, so the link to the 2026 goal can't follow it there.
    const carried = fixture.service.get(WORKSPACE_ID, fixture.service.get(WORKSPACE_ID, week.id).parentGoalId!)
    expect(carried).toMatchObject({ periodStart: '2027-01-01', type: 'secondary', parentGoalId: null })
  })
})

describe('carrying a checklist over', () => {
  const carry = async (ticked: number) => {
    const goal = pastGoal({ periodStart: '2026-12-07', measure: 'checklist', checklist: [{ name: 'Grammar', weight: 60 }, { name: 'Speaking' }] })
    for (const item of goal.checklist!.slice(0, ticked)) fixture.service.setChecklistItem(WORKSPACE_ID, goal.id, item.id, true)
    fixture.reviewService.completeReview(WORKSPACE_ID, { periodType: 'week', periodStart: '2026-12-07', items: [notDone(goal.id, 'carry')] })
    const [next] = await fixture.service.list(WORKSPACE_ID, { periodType: 'week', periodStart: '2026-12-14' })
    return { goal, next: next! }
  }

  it('keeps the whole list and its ticks', async () => {
    const { goal, next } = await carry(1)
    expect(next).toMatchObject({ checklist: goal.checklist, targetValue: 100, progress: { value: 60, pace: null, doneItemIds: [goal.checklist![0]!.id] } })
  })

  it('opens the last item again when everything was ticked but not done', async () => {
    const { next } = await carry(2)
    expect(next).toMatchObject({ status: 'active', progress: { value: 60 } })
  })
})
