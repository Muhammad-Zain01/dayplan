/**
 * Returns the timestamp for a change to a synced record. It is always later than the previous one, so a
 * clock set backwards can never make a new edit look older than the copy already stored in the backup.
 */
export function nextUpdatedAt(previous: string | null | undefined, now: Date): string {
  const previousTime = previous ? new Date(previous).getTime() : Number.NaN
  return new Date(Number.isNaN(previousTime) ? now.getTime() : Math.max(now.getTime(), previousTime + 1)).toISOString()
}
