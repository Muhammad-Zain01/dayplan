export type SqlRow = Record<string, unknown>

export interface SqlExecutor {
  query<Row extends SqlRow>(text: string, params?: readonly unknown[]): Promise<Row[]>
}

export interface TransactionOptions {
  readOnly?: boolean
  statementTimeoutMs?: number
}

/** The only way Dayplan talks to Supabase. Everything runs inside a transaction. */
export interface SqlClient {
  transaction<T>(work: (transaction: SqlExecutor) => Promise<T>, options?: TransactionOptions): Promise<T>
  close(): Promise<void>
}
