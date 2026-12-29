import type * as z from 'zod/v4'
import { remoteExpression } from '../remote/remoteSql'
import type { SqlClient, SqlExecutor } from '../remote/SqlClient'
import { syncedTable } from '../syncedTables'
import { GoalSyncRowSchema, ProgressSyncRowSchema, type GoalSyncRow, type ProgressSyncRow } from './goalRows'
import type { GoalSyncTable } from './GoalSyncRepository'

const READ_TIMEOUT_MS = 15_000

export interface RemoteRows<Row> {
  valid: Row[]
  /** Records the app can't use. They are left alone on both sides. */
  unreadable: string[]
}

export interface RemoteGoalRows {
  goals: RemoteRows<GoalSyncRow>
  entries: RemoteRows<ProgressSyncRow>
}

/** Reads every goal and progress entry from one moment in Supabase. */
export function readRemoteGoals(client: SqlClient): Promise<RemoteGoalRows> {
  return client.transaction(async (transaction) => {
    // Both reads have to describe the same moment, or an entry could look deleted.
    await transaction.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ')
    return {
      goals: await readRows(transaction, 'goals', GoalSyncRowSchema),
      entries: await readRows(transaction, 'goal_progress_entries', ProgressSyncRowSchema),
    }
  }, { readOnly: true, statementTimeoutMs: READ_TIMEOUT_MS })
}

async function readRows<Schema extends z.ZodType>(transaction: SqlExecutor, table: GoalSyncTable, schema: Schema): Promise<RemoteRows<z.output<Schema>>> {
  const rows = await transaction.query<{ id: string }>(`SELECT ${syncedTable(table).columns.map(remoteExpression).join(', ')} FROM dayplan.${table}`)
  const result: RemoteRows<z.output<Schema>> = { valid: [], unreadable: [] }
  for (const row of rows) {
    const parsed = schema.safeParse(row)
    if (parsed.success) result.valid.push(parsed.data)
    else result.unreadable.push(row.id)
  }
  return result
}
