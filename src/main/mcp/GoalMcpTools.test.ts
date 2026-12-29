import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { GoalFixture, goalDraft } from '../testing/goalFixtures'
import { WORKSPACE_ID } from '../testing/testDatabase'
import { registerTools, type RegisteredTool } from '../testing/toolHarness'
import { GoalMcpTools } from './GoalMcpTools'

let fixture: GoalFixture
let tools: Map<string, RegisteredTool>
beforeEach(() => {
  fixture = new GoalFixture()
  tools = registerTools(new GoalMcpTools(fixture.service, () => fixture.now))
})
afterEach(() => fixture.cleanUp())

async function call(name: string, input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const tool = tools.get(name)!
  const parsed = tool.config.inputSchema.parse({ workspace_id: WORKSPACE_ID, ...input }) as Record<string, unknown>
  const { structuredContent } = await tool.handler(parsed)
  expect(tool.config.outputSchema.safeParse(structuredContent).error).toBeUndefined()
  return structuredContent
}

describe('GoalMcpTools', () => {
  it('describes reads, writes, and deletion accurately', () => {
    expect([...tools].map(([name, { config }]) => [name, config.annotations.readOnlyHint, config.annotations.destructiveHint])).toEqual([
      ['goals_list', true, false],
      ['goal_create', false, false],
      ['goal_update', false, false],
      ['goal_add_progress', false, false],
      ['goal_check_item', false, false],
      ['goal_delete', false, true],
    ])
    expect(tools.get('goal_add_progress')!.config.annotations.idempotentHint).toBe(false)
    expect(tools.get('goal_delete')!.config.description).toContain('progress entries are removed too')
  })

  it('requires a workspace, and a target and unit for a number goal', async () => {
    const schema = tools.get('goal_create')!.config.inputSchema
    const valid = { workspace_id: WORKSPACE_ID, period_type: 'week', title: 'Read', target_value: 20, unit: 'pages' }
    expect(schema.safeParse(valid).success).toBe(true)
    expect(schema.safeParse({ ...valid, workspace_id: undefined }).success).toBe(false)
    expect(schema.safeParse({ ...valid, source: 'supabase' }).success).toBe(false)
    await expect(call('goal_create', { period_type: 'week', title: 'Read', unit: 'pages' })).rejects.toThrow('Enter a number for the target.')
    await expect(call('goal_create', { period_type: 'week', title: 'Read', target_value: 20 })).rejects.toThrow('Add a unit')
  })

  it('works with percentage, stages, and supporting goals', async () => {
    const main = await call('goal_create', { period_type: 'month', title: 'Learn German', type: 'primary', stages: [{ name: 'A1' }, { name: 'A2' }, { name: 'B1' }] })
    expect(main).toMatchObject({ type: 'primary', measure: 'stages', targetValue: 2, progress: { pace: null } })
    await expect(call('goal_add_progress', { goal_id: main.id, amount: 1 })).rejects.toThrow('stage that was reached')
    await expect(call('goal_add_progress', { goal_id: main.id, stage: 'C2' })).rejects.toThrow('A2, B1')
    expect(await call('goal_add_progress', { goal_id: main.id, stage: 'a2' })).toMatchObject({ progress: { value: 1, percent: 50 } })

    const helper = await call('goal_create', { period_type: 'week', title: 'Course', type: 'supporting', measure: 'percentage', parent_goal_id: main.id })
    expect(helper).toMatchObject({ type: 'supporting', parentGoalId: main.id, targetValue: 100, unit: '%' })
    expect(await call('goal_add_progress', { goal_id: helper.id, amount: 40 })).toMatchObject({ progress: { value: 40 } })
    // The month covers the week, so the link stays when the goal stops being a supporting one.
    expect(await call('goal_update', { goal_id: helper.id, type: 'secondary' })).toMatchObject({ type: 'secondary', parentGoalId: main.id })

    const follower = await call('goal_create', { period_type: 'week', title: 'Words', target_value: 50, unit: 'words', parent_goal_id: main.id })
    expect(follower).toMatchObject({ type: 'secondary', parentGoalId: main.id })
    const sameMonth = await call('goal_create', { period_type: 'month', title: 'Podcast', type: 'supporting', target_value: 4, unit: 'episodes', parent_goal_id: main.id })
    expect(await call('goal_update', { goal_id: sameMonth.id, type: 'primary' })).toMatchObject({ type: 'primary', parentGoalId: null })
  })

  it('creates, lists, updates, completes, and deletes a goal', async () => {
    const created = await call('goal_create', { period_type: 'week', title: 'Read', target_value: 20, unit: 'pages' })
    expect(created).toMatchObject({ periodStart: '2026-12-14', deadline: '2026-12-20', type: 'secondary', measure: 'number', status: 'active' })
    const goal_id = created.id
    expect(await call('goal_update', { goal_id, target_value: 10 })).toMatchObject({ title: 'Read', targetValue: 10, unit: 'pages' })
    expect(await call('goal_add_progress', { goal_id, amount: 10, note: 'Chapter 1' })).toMatchObject({ status: 'completed' })
    expect((await call('goals_list', {})).goals).toHaveLength(1)
    expect((await call('goals_list', { period_type: 'week', period_date: '2026-12-25' })).goals).toEqual([])
    expect(await call('goal_delete', { goal_id })).toEqual({ deleted: true })
    expect((await call('goals_list', { period_type: 'week' })).goals).toEqual([])
  })

  it('keeps the parent unless it is changed and can clear it', async () => {
    const month = fixture.service.create(WORKSPACE_ID, goalDraft({ periodType: 'month' }))
    const week = fixture.service.create(WORKSPACE_ID, goalDraft({ parentGoalId: month.id }))
    expect(await call('goal_update', { goal_id: week.id, title: 'New' })).toMatchObject({ parentGoalId: month.id })
    expect(await call('goal_update', { goal_id: week.id, parent_goal_id: null })).toMatchObject({ type: 'secondary', parentGoalId: null })
  })

  it('creates a weighted checklist and ticks items by name', async () => {
    const goal = await call('goal_create', { period_type: 'week', title: 'English', checklist: [{ name: 'Grammar', weight: 40 }, { name: 'Speaking' }, { name: 'Writing' }] })
    expect(goal).toMatchObject({ measure: 'checklist', unit: '%', targetValue: 100, checklist: [{ name: 'Grammar', share: 40, done: false }, { name: 'Speaking', share: 30 }, { name: 'Writing', share: 30 }] })
    const goal_id = goal['id']

    expect(await call('goal_check_item', { goal_id, item: 'grammar' })).toMatchObject({ progress: { value: 40 }, checklist: [{ done: true }, { done: false }, { done: false }] })
    await expect(call('goal_check_item', { goal_id, item: 'Reading' })).rejects.toThrow('Grammar, Speaking, Writing')
    await expect(call('goal_add_progress', { goal_id, amount: 10 })).rejects.toThrow('Tick an item')

    const renamedList = await call('goal_update', { goal_id, checklist: [{ name: 'Grammar', weight: 70 }, { name: 'Listening' }] })
    expect(renamedList).toMatchObject({ progress: { value: 70 }, checklist: [{ name: 'Grammar', done: true }, { name: 'Listening', share: 30, done: false }] })
    expect(await call('goal_check_item', { goal_id, item: 'Grammar', done: false })).toMatchObject({ progress: { value: 0 } })
  })
})
