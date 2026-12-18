import type { DueReview } from '../../shared/domain'
import { nextLocalDay } from '../../shared/period'

/** Recomputes due reviews at each local midnight and whenever it is told to, and reports changes. */
export class ReviewScheduler {
  private timer: NodeJS.Timeout | null = null
  private lastReported: string | null = null

  constructor(
    private readonly getDueReviews: () => DueReview[],
    private readonly onDueChanged: (reviews: DueReview[]) => void,
    private readonly clock: () => Date = () => new Date(),
  ) {}

  start(): void {
    this.refresh()
  }

  /** Call after the computer wakes, the workspace changes, or goals change. */
  refresh(): void {
    this.scheduleMidnight()
    const reviews = this.getDueReviews()
    const signature = JSON.stringify(reviews)
    if (signature === this.lastReported) return
    this.lastReported = signature
    this.onDueChanged(reviews)
  }

  stop(): void {
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
  }

  private scheduleMidnight(): void {
    this.stop()
    const now = this.clock()
    this.timer = setTimeout(() => this.refresh(), Math.max(1_000, nextLocalDay(now).getTime() - now.getTime() + 250))
    this.timer.unref()
  }
}
