import { describe, expect, it } from 'vitest'
import { addLocalDays, dateRangeLabel, isDateInPeriod, isDateKey, isPeriodAligned, localDaysBetween, nextPeriodStart, periodEndExclusive, periodLabel, periodLastDay, periodStartFor, shiftPeriod, startOfLocalDay } from './period'

describe('period rules', () => {
  it('starts weeks on Monday, including across month and year ends', () => {
    expect(periodStartFor('week', new Date(2026, 11, 18, 23, 59))).toBe('2026-12-14')
    expect(periodStartFor('week', new Date(2026, 11, 14, 0, 0))).toBe('2026-12-14')
    expect(periodStartFor('week', new Date(2026, 11, 20, 23, 59, 59))).toBe('2026-12-14')
    expect(periodStartFor('week', new Date(2027, 0, 2))).toBe('2026-12-28')
    expect(periodStartFor('month', new Date(2026, 1, 28))).toBe('2026-02-01')
    expect(periodStartFor('year', new Date(2026, 11, 31, 23, 59))).toBe('2026-01-01')
  })

  it('moves between periods and reports their edges', () => {
    expect(nextPeriodStart('week', '2026-12-28')).toBe('2027-01-04')
    expect(nextPeriodStart('month', '2026-12-01')).toBe('2027-01-01')
    expect(nextPeriodStart('year', '2026-01-01')).toBe('2027-01-01')
    expect(shiftPeriod('month', '2026-03-01', -1)).toBe('2026-02-01')
    expect(shiftPeriod('week', '2027-01-04', -1)).toBe('2026-12-28')
    expect(periodEndExclusive('month', '2028-02-01')).toBe('2028-03-01')
    expect(periodLastDay('month', '2028-02-01')).toBe('2028-02-29')
    expect(periodLastDay('week', '2026-12-14')).toBe('2026-12-20')
  })

  it('recognises aligned starts and days inside a period', () => {
    expect(isPeriodAligned('week', '2026-12-14')).toBe(true)
    expect(isPeriodAligned('week', '2026-12-15')).toBe(false)
    expect(isPeriodAligned('month', '2026-12-01')).toBe(true)
    expect(isPeriodAligned('year', '2026-02-01')).toBe(false)
    expect(isPeriodAligned('month', '2026-13-01')).toBe(false)
    expect(isDateInPeriod('week', '2026-12-14', '2026-12-20')).toBe(true)
    expect(isDateInPeriod('week', '2026-12-14', '2026-12-21')).toBe(false)
  })

  it('labels periods', () => {
    expect(periodLabel('week', '2026-12-14')).toBe('Dec 14 – 20, 2026')
    expect(periodLabel('week', '2026-11-30')).toBe('Nov 30 – Dec 6, 2026')
    expect(periodLabel('week', '2026-12-28')).toBe('Dec 28, 2026 – Jan 3, 2027')
    expect(periodLabel('month', '2026-12-01')).toBe('December 2026')
    expect(periodLabel('year', '2026-01-01')).toBe('2026')
    expect(dateRangeLabel('2026-12-01', '2026-12-31')).toBe('Dec 1 – 31, 2026')
  })

  it('rejects dates that do not exist', () => {
    expect(isDateKey('2026-02-30')).toBe(false)
    expect(isDateKey('2026-2-3')).toBe(false)
    expect(() => startOfLocalDay('2026-02-30')).toThrow('Choose a valid date.')
  })

  it('lists and shifts local days', () => {
    expect(localDaysBetween('2026-02-27', '2026-03-02')).toEqual(['2026-02-27', '2026-02-28', '2026-03-01'])
    expect(addLocalDays('2026-12-31', 1)).toBe('2027-01-01')
  })
})
