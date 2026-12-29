export function niceMaximum(value: number, steps = 4): number {
  if (value <= 0) return steps
  const rough = value / steps
  const magnitude = 10 ** Math.floor(Math.log10(rough))
  const step = [1, 2, 2.5, 5, 10].find((candidate) => candidate * magnitude >= rough) ?? 10
  return step * magnitude * steps
}

export function niceMinuteMaximum(seconds: number, steps = 4): number {
  const minutes = Math.max(1, seconds / 60)
  const roughStep = minutes / steps
  const step = [1, 2, 5, 10, 15, 20, 30, 60, 90, 120, 180, 240, 300, 600, 900, 1200].find((candidate) => candidate >= roughStep) ?? Math.ceil(roughStep / 600) * 600
  return step * steps * 60
}

export function topRoundedBar(x: number, y: number, width: number, height: number, radius = 4): string {
  const r = Math.max(0, Math.min(radius, width / 2, height))
  const bottom = y + height
  return `M ${x} ${bottom} L ${x} ${y + r} Q ${x} ${y} ${x + r} ${y} L ${x + width - r} ${y} Q ${x + width} ${y} ${x + width} ${y + r} L ${x + width} ${bottom} Z`
}
