import type { SyncedColumn } from '../syncedTables'

/** Same text form the app stores locally. */
export const instant = (column: string, name = column.split('.').at(-1)): string => `to_char(${column} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS ${name}`

/** Reads a synced column in the form the app stores locally. */
export function remoteExpression({ name, type }: SyncedColumn): string {
  if (type === 'timestamptz') return instant(name)
  if (type === 'numeric') return `${name}::float8`
  return type === 'date' ? `${name}::text` : name
}
