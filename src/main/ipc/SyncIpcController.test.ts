import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { IpcHarness } from '../testing/ipcHarness'
import { CONNECTION_STRING, SECRET_PASSWORD, SyncFixture } from '../testing/syncFixtures'
import { SyncApplicationService } from '../sync/SyncApplicationService'
import { SyncScheduler } from '../sync/SyncScheduler'
import type { SqlClient } from '../sync/remote/SqlClient'

const harness = vi.hoisted(() => ({ current: null as unknown as IpcHarness }))
vi.mock('electron', () => ({ ipcMain: { handle: (...input: Parameters<IpcHarness['ipcMain']['handle']>) => harness.current.ipcMain.handle(...input) } }))
const { SyncIpcController } = await import('./SyncIpcController')
const { IpcRouter } = await import('./IpcRouter')

describe('sync channels', () => {
  let fixture: SyncFixture
  let scheduler: SyncScheduler
  const leaky = Object.assign(new Error(`could not log in with ${CONNECTION_STRING}`), { code: '28P01' })
  beforeEach(() => {
    harness.current = new IpcHarness()
    fixture = new SyncFixture({ transaction: async () => { throw leaky }, close: async () => undefined } as SqlClient)
    scheduler = new SyncScheduler(fixture.sync, () => fixture.online)
    const router = new IpcRouter(harness.current.window)
    fixture.sync.subscribe((status) => router.send('sync:status', status))
    new SyncIpcController(new SyncApplicationService(fixture.connection, fixture.sync, scheduler, fixture.differences, fixture.goalSync)).register(router)
  })
  afterEach(() => { scheduler.stop(); fixture.sync.stop(); fixture.cleanUp() })

  it('never returns or sends the connection string, user, or password', async () => {
    const seen: string[] = []
    const call = async (channel: string, input?: unknown): Promise<void> => {
      try { seen.push(JSON.stringify(await harness.current.invoke(channel, input)) ?? '') }
      catch (error) { seen.push(`${(error as Error).message} ${(error as Error).stack} ${JSON.stringify(error)}`) }
    }
    await call('sync:save-connection', { connection_string: `${CONNECTION_STRING}?sslmode=disable` })
    await call('sync:save-connection', { connection_string: CONNECTION_STRING, extra: CONNECTION_STRING })
    await call('sync:save-connection', { connection_string: CONNECTION_STRING })
    for (const channel of harness.current.handlers.keys()) if (channel !== 'sync:save-connection') await call(channel)
    seen.push(JSON.stringify(harness.current.sent))

    expect(seen.length).toBeGreaterThanOrEqual(harness.current.handlers.size + 2)
    expect(seen.join('\n')).toContain('pooler.example.test')
    expect(seen.join('\n')).not.toContain(SECRET_PASSWORD)
    expect(seen.join('\n')).not.toContain('projectref')
  })

  it('validates payloads and the sender', async () => {
    await expect(harness.current.invoke('sync:save-connection', {})).rejects.toThrow('Paste your Supabase connection string.')
    await expect(harness.current.invoke('sync:save-connection', CONNECTION_STRING)).rejects.toThrow()
    await expect(harness.current.invoke('sync:resolve-goal-conflict', { goalId: 'x', choice: 'local' })).rejects.toThrow('Choose a valid goal.')
    await expect(harness.current.invoke('sync:resolve-goal-conflict', { goalId: '00000000-0000-4000-8000-000000000001', choice: 'both' })).rejects.toThrow('Choose which version to keep.')
    for (const channel of harness.current.handlers.keys()) await expect(harness.current.invoke(channel, undefined, {}), channel).rejects.toThrow('Unauthorized')
  })

  it('reports a failed connection and lets the person disconnect', async () => {
    await harness.current.invoke('sync:save-connection', { connection_string: CONNECTION_STRING })
    expect(await harness.current.invoke('sync:run-now')).toMatchObject({ state: 'error', error: { code: 'auth_failed' } })
    await expect(harness.current.invoke('sync:test-connection')).rejects.toThrow('Supabase rejected the user name or password')
    expect(await harness.current.invoke('sync:disconnect')).toMatchObject({ configured: false, host: null })
    expect(await harness.current.invoke('sync:get-status')).toMatchObject({ state: 'not_configured', error: null })
    await expect(harness.current.invoke('sync:run-now')).rejects.toThrow('Connect Supabase in Settings first.')
  })
})
