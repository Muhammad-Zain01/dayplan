import { describe, expect, it } from 'vitest'
import { summarizeSeries } from './seriesSummary'

const series = (values: number[]) => values.map((value, index) => ({ date: `2026-10-${String(index + 1).padStart(2, '0')}`, value }))

describe('summarizeSeries', () => {
  it('summarizes the most recent window and compares it to the previous full window', () => {
    const summary = summarizeSeries(series([1, 1, 0, 2, 4, 0]), 3)
    expect(summary.total).toBe(6)
    expect(summary.average).toBe(2)
    expect(summary.best?.value).toBe(4)
    expect(summary.activeDays).toBe(2)
    expect(summary.previousTotal).toBe(2)
    expect(summary.change).toBe(200)
  })

  it('omits the comparison when the previous window is incomplete', () => {
    const summary = summarizeSeries(series([3, 1, 2]), 2)
    expect(summary.previousTotal).toBeNull()
    expect(summary.change).toBeNull()
  })

  it('reports no best day when every value is zero', () => {
    expect(summarizeSeries(series([0, 0]), 2).best).toBeNull()
  })
})
