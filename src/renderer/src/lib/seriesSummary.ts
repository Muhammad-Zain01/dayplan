import { percentChange } from './format'

export interface DatedValue {
  date: string
  value: number
}

export interface SeriesSummary {
  entries: DatedValue[]
  total: number
  average: number
  best: DatedValue | null
  activeDays: number
  previousTotal: number | null
  change: number | null
}

export function summarizeSeries(series: readonly DatedValue[], days: number): SeriesSummary {
  const entries = series.slice(-days)
  const previous = series.slice(-days * 2, -days)
  const total = entries.reduce((sum, entry) => sum + entry.value, 0)
  const previousTotal = previous.length === days ? previous.reduce((sum, entry) => sum + entry.value, 0) : null
  const best = entries.reduce<DatedValue | null>((highest, entry) => entry.value > 0 && (!highest || entry.value > highest.value) ? entry : highest, null)
  return {
    entries,
    total,
    average: entries.length ? total / entries.length : 0,
    best,
    activeDays: entries.filter((entry) => entry.value > 0).length,
    previousTotal,
    change: previousTotal === null ? null : percentChange(total, previousTotal),
  }
}
