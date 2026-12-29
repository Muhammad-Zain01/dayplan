import { PERCENTAGE_TARGET } from './goalKinds'

interface Weighted {
  weight?: number | null | undefined
}

/** Hundredths of a percent, so shares add up exactly. */
const WHOLE = PERCENTAGE_TARGET * 100
const hundredths = (percent: number): number => Math.round(percent * 100)
const percent = (value: number): number => value / 100

function weights(items: readonly Weighted[]): { given: number; blanks: number } {
  return {
    given: items.reduce((sum, item) => sum + hundredths(item.weight ?? 0), 0),
    blanks: items.filter((item) => item.weight === null || item.weight === undefined).length,
  }
}

/** Why the weights can't make up exactly 100%, or null when they can. */
export function checklistWeightProblem(items: readonly Weighted[]): string | null {
  const { given, blanks } = weights(items)
  if (items.length === 0) return null
  if (given > WHOLE) return `The weights add up to ${percent(given)}%. Keep them at 100% or less.`
  if (blanks === 0) return given === WHOLE ? null : `The weights add up to ${percent(given)}%. Make them 100%, or leave one blank.`
  return WHOLE - given < blanks ? 'The weights leave nothing for the items without one.' : null
}

/** Each item’s share in percent: its weight, or an equal part of what the weighted ones leave. */
export function checklistShares(items: readonly Weighted[]): number[] {
  const { given, blanks } = weights(items)
  const left = Math.max(0, WHOLE - given)
  const each = blanks > 0 ? Math.floor(left / blanks) : 0
  let extra = blanks > 0 ? left - each * blanks : 0
  return items.map((item) => {
    if (item.weight !== null && item.weight !== undefined) return item.weight
    const share = each + (extra > 0 ? 1 : 0)
    extra -= 1
    return percent(share)
  })
}

/** The percentage reached: the shares of the ticked items. */
export function checklistValue(items: readonly (Weighted & { id: string })[], doneIds: readonly string[]): number {
  const done = new Set(doneIds)
  return percent(checklistShares(items).reduce((sum, share, index) => sum + (done.has(items[index]!.id) ? hundredths(share) : 0), 0))
}
