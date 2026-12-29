/** One hue from pale to full. Days and hours without any value keep the empty track color. */
export function heatColor(color: string, share: number): string {
  if (share <= 0) return 'var(--chart-track)'
  return `color-mix(in srgb, ${color} ${Math.round(20 + 80 * Math.min(1, share))}%, var(--card))`
}

export function HeatLegend({ color }: { color: string }) {
  return <div className="flex items-center gap-1 text-[10px] text-subtle-foreground" aria-hidden="true">
    <span className="mr-0.5">Less</span>
    {[0, 0.1, 0.4, 0.7, 1].map((share) => <span key={share} className="h-2.5 w-2.5 rounded-[3px]" style={{ backgroundColor: heatColor(color, share) }} />)}
    <span className="ml-0.5">More</span>
  </div>
}
