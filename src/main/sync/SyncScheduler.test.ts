import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SyncScheduler } from './SyncScheduler'
import type { SyncOutcome } from './SyncService'

describe('SyncScheduler', () => {
  let online = true
  let outcome: SyncOutcome = 'completed'
  const run = vi.fn(async () => outcome)
  let scheduler: SyncScheduler
  const pass = (seconds: number) => vi.advanceTimersByTimeAsync(seconds * 1000)

  beforeEach(() => {
    vi.useFakeTimers()
    online = true
    outcome = 'completed'
    run.mockImplementation(async () => outcome)
    scheduler = new SyncScheduler({ run }, () => online)
  })
  afterEach(() => { scheduler.stop(); vi.useRealTimers() })

  it('runs after startup, then every five minutes', async () => {
    scheduler.start()
    await pass(9)
    expect(run).not.toHaveBeenCalled()
    await pass(1)
    expect(run).toHaveBeenCalledTimes(1)
    await pass(299)
    expect(run).toHaveBeenCalledTimes(1)
    await pass(1)
    expect(run).toHaveBeenCalledTimes(2)
  })

  it('uploads edits after two seconds, even during a steady stream', async () => {
    for (let second = 0; second < 3; second += 1) { scheduler.notifyLocalChange(); await pass(1) }
    expect(run).toHaveBeenCalledTimes(1)
  })

  it('waits longer after each failure, and Sync now skips the wait', async () => {
    outcome = 'failed'
    await scheduler.runNow()
    scheduler.notifyLocalChange()
    await pass(29)
    expect(run).toHaveBeenCalledTimes(1)
    await pass(1)
    expect(run).toHaveBeenCalledTimes(2)
    await pass(59)
    expect(run).toHaveBeenCalledTimes(2)
    await pass(1)
    expect(run).toHaveBeenCalledTimes(3)
    await scheduler.runNow()
    expect(run).toHaveBeenCalledTimes(4)
    for (let index = 0; index < 8; index += 1) await pass(15 * 60)
    const calls = run.mock.calls.length
    await pass(15 * 60 - 1)
    expect(run.mock.calls.length - calls).toBeLessThanOrEqual(1)
    outcome = 'completed'
    await scheduler.runNow()
    scheduler.notifyLocalChange()
    run.mockClear()
    await pass(30)
    expect(run).toHaveBeenCalledTimes(1)
  })

  it('runs as soon as the connection returns', async () => {
    online = false
    outcome = 'offline'
    await scheduler.runNow()
    await pass(60)
    expect(run).toHaveBeenCalledTimes(1)
    online = true
    outcome = 'completed'
    await pass(5)
    expect(run).toHaveBeenCalledTimes(2)
    await pass(60)
    expect(run).toHaveBeenCalledTimes(2)
  })

  it('plans nothing after it stops', async () => {
    scheduler.start()
    scheduler.stop()
    scheduler.notifyLocalChange()
    await pass(600)
    expect(run).not.toHaveBeenCalled()
  })
})
