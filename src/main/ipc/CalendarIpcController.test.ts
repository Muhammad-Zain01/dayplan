import { describe, expect, it, vi } from 'vitest'
import { IpcHarness } from '../testing/ipcHarness'
import { WORKSPACE_ID } from '../testing/testDatabase'

const harness = vi.hoisted(() => ({ current: null as unknown as IpcHarness }))
vi.mock('electron', () => ({ ipcMain: { handle: (...input: Parameters<IpcHarness['ipcMain']['handle']>) => harness.current.ipcMain.handle(...input) } }))
const { CalendarIpcController } = await import('./CalendarIpcController')
const { IpcRouter } = await import('./IpcRouter')

describe('calendar:range', () => {
  it('validates the payload and the sender', async () => {
    harness.current = new IpcHarness()
    const getCalendarRange = vi.fn(async () => ({}))
    new CalendarIpcController({ getCalendarRange } as never, {} as never, { getActiveWorkspaceId: () => WORKSPACE_ID } as never).register(new IpcRouter(harness.current.window))
    const range = { from: '2026-12-01T00:00:00.000Z', to: '2026-12-02T00:00:00.000Z' }

    await harness.current.invoke('calendar:range', range)
    expect(getCalendarRange).toHaveBeenCalledWith(WORKSPACE_ID, range, undefined)
    await harness.current.invoke('calendar:range', { ...range, source: 'supabase' })
    expect(getCalendarRange).toHaveBeenLastCalledWith(WORKSPACE_ID, range, 'supabase')

    await expect(harness.current.invoke('calendar:range', { ...range, source: 'elsewhere' })).rejects.toThrow()
    await expect(harness.current.invoke('calendar:range', { ...range, workspace_id: WORKSPACE_ID })).rejects.toThrow()
    await expect(harness.current.invoke('calendar:range', { from: 'x', to: range.to })).rejects.toThrow('Choose a valid start date.')
    await expect(harness.current.invoke('calendar:range', range, {})).rejects.toThrow('Unauthorized')
  })
})

describe('dashboard:daily-activity', () => {
  it('accepts only a month or a year', async () => {
    harness.current = new IpcHarness()
    const getDailyActivity = vi.fn(async () => ({}))
    new CalendarIpcController({} as never, { getDailyActivity } as never, { getActiveWorkspaceId: () => WORKSPACE_ID } as never).register(new IpcRouter(harness.current.window))
    await harness.current.invoke('dashboard:daily-activity', { span: 'year' })
    expect(getDailyActivity).toHaveBeenCalledWith(WORKSPACE_ID, 'year')
    await expect(harness.current.invoke('dashboard:daily-activity', { span: 'decade' })).rejects.toThrow('Choose month or year.')
    await expect(harness.current.invoke('dashboard:daily-activity', { span: 'year' }, {})).rejects.toThrow('Unauthorized')
  })
})
