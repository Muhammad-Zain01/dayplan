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
      ['goal_delete', false, true],
    ])
    expect(tools.get('goal_add_progress')!.config.annotations.idempotentHint).toBe(false)
    expect(tools.get('goal_delete')!.config.description).toContain('progress entries are removed too')
  })

  it('requires a workspace, a numeric target, and a unit', () => {
    const schema = tools.get('goal_create')!.config.inputSchema
    const valid = { workspace_id: WORKSPACE_ID, period_type: 'week', title: 'Read', target_value: 20, unit: 'pages' }
    expect(schema.safeParse(valid).success).toBe(true)
    for (const key of ['workspace_id', 'target_value', 'unit']) expect(schema.safeParse({ ...valid, [key]: undefined }).success).toBe(false)
    expect(schema.safeParse({ ...valid, source: 'supabase' }).success).toBe(false)
  })

  it('creates, lists, updates, completes, and deletes a goal', async () => {
    const created = await call('goal_create', { period_type: 'week', title: 'Read', target_value: 20, unit: 'pages' })
    expect(created).toMatchObject({ periodStart: '2026-12-14', deadline: '2026-12-20', priority: 1, status: 'active' })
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
    expect(await call('goal_update', { goal_id: week.id, parent_goal_id: null })).toMatchObject({ parentGoalId: null })
  })
})
