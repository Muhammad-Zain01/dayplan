import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GoalFixture, goalDraft } from '../testing/goalFixtures'
import { IpcHarness } from '../testing/ipcHarness'

const harness = vi.hoisted(() => ({ current: null as unknown as IpcHarness }))
vi.mock('electron', () => ({ ipcMain: { handle: (...input: Parameters<IpcHarness['ipcMain']['handle']>) => harness.current.ipcMain.handle(...input) } }))
const { GoalIpcController } = await import('./GoalIpcController')
const { IpcRouter } = await import('./IpcRouter')

let fixture: GoalFixture
beforeEach(() => {
  harness.current = new IpcHarness()
  fixture = new GoalFixture()
  new GoalIpcController(fixture.service, fixture.workspaces).register(new IpcRouter(harness.current.window))
})
afterEach(() => fixture.cleanUp())

describe('goal IPC', () => {
  it('runs the full goal flow in the active workspace', async () => {
    const goal = await harness.current.invoke('goals:create', goalDraft()) as { id: string }
    await harness.current.invoke('goals:add-progress', { goalId: goal.id, entry: { amount: 4, recordedOn: '2026-12-18' } })
    expect(await harness.current.invoke('goals:list-current', {})).toMatchObject({ week: [{ id: goal.id, status: 'completed' }] })
    const [entry] = await harness.current.invoke('goals:list-progress', { goalId: goal.id }) as Array<{ id: string }>
    expect(await harness.current.invoke('goals:remove-progress', { goalId: goal.id, entryId: entry!.id })).toMatchObject({ status: 'active' })
    await harness.current.invoke('goals:delete', { goalId: goal.id })
    expect(await harness.current.invoke('goals:list-period', { periodType: 'week', periodStart: '2026-12-14' })).toEqual([])
  })

  it('rejects bad IDs, unknown keys, and a source on any write', async () => {
    const id = '00000000-0000-4000-8000-00000000000a'
    await expect(harness.current.invoke('goals:delete', { goalId: 'nope' })).rejects.toThrow('Choose a valid goal.')
    const writes: Array<[string, object]> = [
      ['goals:create', goalDraft()],
      ['goals:update', { goalId: id, draft: goalDraft() }],
      ['goals:delete', { goalId: id }],
      ['goals:add-progress', { goalId: id, entry: { amount: 1, recordedOn: '2026-12-18' } }],
      ['goals:remove-progress', { goalId: id, entryId: id }],
    ]
    for (const [channel, input] of writes) await expect(harness.current.invoke(channel, { ...input, source: 'supabase' })).rejects.toThrow('Unrecognized key')
  })
})
