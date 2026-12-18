import type { SyncOutcome } from './SyncService'

const STARTUP_DELAY_MS = 10_000
const CHANGE_DELAY_MS = 30_000
const POLL_INTERVAL_MS = 5 * 60_000
const FIRST_RETRY_MS = 30_000
const LONGEST_RETRY_MS = 15 * 60_000
const ONLINE_CHECK_MS = 5_000

export interface SyncRunner {
  run(): Promise<SyncOutcome>
}

/** Decides when to sync. It runs only in the app with a window, never in the MCP stdio process. */
export class SyncScheduler {
  private timer: NodeJS.Timeout | null = null
  private onlineCheck: NodeJS.Timeout | null = null
  private dueAt = 0
  private retryAt = 0
  private failures = 0
  private stopped = false

  constructor(
    private readonly sync: SyncRunner,
    private readonly isOnline: () => boolean,
  ) {}

  start(): void {
    this.plan(STARTUP_DELAY_MS)
  }

  /** Waits briefly so several edits travel together, but a steady stream of edits can't postpone the upload. */
  notifyLocalChange(): void {
    this.plan(CHANGE_DELAY_MS)
  }

  /** Skips the wait after a failure. */
  async runNow(): Promise<SyncOutcome> {
    this.retryAt = 0
    return this.run()
  }

  /** Plans the next run after one that was started elsewhere, such as from Settings. */
  handleOutcome(outcome: SyncOutcome): void {
    if (this.stopped || outcome === 'stopped') return
    this.failures = outcome === 'failed' ? this.failures + 1 : 0
    this.retryAt = outcome === 'failed' ? Date.now() + Math.min(LONGEST_RETRY_MS, FIRST_RETRY_MS * 2 ** (this.failures - 1)) : 0
    if (outcome === 'failed') this.clearTimer()
    if (outcome === 'offline') this.watchConnection()
    this.plan(outcome === 'failed' ? this.retryAt - Date.now() : POLL_INTERVAL_MS)
  }

  stop(): void {
    this.stopped = true
    this.clearTimer()
    this.stopWatchingConnection()
  }

  private async run(): Promise<SyncOutcome> {
    this.clearTimer()
    const outcome = await this.sync.run()
    this.handleOutcome(outcome)
    return outcome
  }

  private plan(delayMs: number): void {
    if (this.stopped) return
    const at = Math.max(Date.now() + delayMs, this.retryAt)
    if (this.timer && this.dueAt <= at) return
    this.clearTimer()
    this.dueAt = at
    this.timer = setTimeout(() => {
      this.timer = null
      void this.run()
    }, at - Date.now())
    this.timer.unref()
  }

  private watchConnection(): void {
    if (this.onlineCheck) return
    this.onlineCheck = setInterval(() => {
      if (!this.isOnline()) return
      this.stopWatchingConnection()
      void this.run()
    }, ONLINE_CHECK_MS)
    this.onlineCheck.unref()
  }

  private stopWatchingConnection(): void {
    if (this.onlineCheck) clearInterval(this.onlineCheck)
    this.onlineCheck = null
  }

  private clearTimer(): void {
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
  }
}
