import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DueReview } from '../../shared/domain'
import { ReviewScheduler } from './ReviewScheduler'

const review = (periodStart: string): DueReview => ({ periodType: 'week', periodStart, periodEnd: '2026-12-21', goalsTotal: 2, goalsCompleted: 1 })

beforeEach(() => { vi.useFakeTimers({ now: new Date(2026, 11, 20, 23, 0) }) })
afterEach(() => vi.useRealTimers())

describe('ReviewScheduler', () => {
  it('reports reviews that were already due at launch', () => {
    const report = vi.fn()
    new ReviewScheduler(() => [review('2026-12-07')], report).start()
    expect(report).toHaveBeenCalledWith([review('2026-12-07')])
  })

  it('checks again at each local midnight and reports only changes', () => {
    const report = vi.fn()
    const scheduler = new ReviewScheduler(() => new Date() >= new Date(2026, 11, 21) ? [review('2026-12-14')] : [], report)
    scheduler.start()
    expect(report.mock.calls).toEqual([[[]]])
    vi.advanceTimersByTime(59 * 60_000)
    expect(report).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(2 * 60_000)
    expect(report).toHaveBeenLastCalledWith([review('2026-12-14')])
    vi.advanceTimersByTime(3 * 24 * 3_600_000)
    expect(report).toHaveBeenCalledTimes(2)
  })

  it('refreshes after sleep and stops cleanly', () => {
    const report = vi.fn()
    let reviews: DueReview[] = []
    const scheduler = new ReviewScheduler(() => reviews, report)
    scheduler.start()
    reviews = [review('2026-12-14')]
    scheduler.refresh()
    expect(report).toHaveBeenCalledTimes(2)
    scheduler.stop()
    reviews = []
    vi.advanceTimersByTime(48 * 3_600_000)
    expect(report).toHaveBeenCalledTimes(2)
  })
})
