import { Pool, type PoolClient, type PoolConfig } from 'pg'
import type { ConnectionDetails } from '../connectionString'
import { toRemoteError } from './RemoteError'
import type { SqlClient, SqlExecutor, SqlRow, TransactionOptions } from './SqlClient'

const STATEMENT_TIMEOUT_MS = 30_000

/** Every Supabase connection is encrypted and checks the server's certificate. There is no setting to turn that off. */
export function supabasePoolConfig(connection: ConnectionDetails, trustedCertificates: readonly string[], applicationName: string): PoolConfig {
  // Parts are passed separately because pg lets a connection string override the TLS settings.
  return {
    host: connection.host,
    port: connection.port,
    user: connection.user,
    password: connection.password,
    database: connection.database,
    ssl: { ca: [...trustedCertificates], rejectUnauthorized: true },
    application_name: applicationName,
  }
}

export class PgSqlClient implements SqlClient {
  private readonly pool: Pool

  constructor(config: PoolConfig) {
    this.pool = new Pool({
      ...config,
      max: 2,
      connectionTimeoutMillis: 10_000,
      idleTimeoutMillis: 30_000,
      // Notices a dead connection that the server's own time limit can't report.
      query_timeout: STATEMENT_TIMEOUT_MS + 5_000,
      keepAlive: true,
      allowExitOnIdle: true,
    })
    // An idle connection that drops would otherwise crash the app. The next run opens a new one.
    this.pool.on('error', () => undefined)
  }

  async transaction<T>(work: (transaction: SqlExecutor) => Promise<T>, options: TransactionOptions = {}): Promise<T> {
    let client: PoolClient
    try {
      client = await this.pool.connect()
    } catch (error) {
      throw toRemoteError(error)
    }
    const executor: SqlExecutor = {
      query: async <Row extends SqlRow>(text: string, params: readonly unknown[] = []) => (await client.query<Row>(text, [...params])).rows,
    }
    try {
      await client.query(options.readOnly ? 'BEGIN READ ONLY' : 'BEGIN')
      // Set per transaction: poolers may ignore connection-level settings.
      await client.query(`SET LOCAL statement_timeout = ${Math.trunc(options.statementTimeoutMs ?? STATEMENT_TIMEOUT_MS)}`)
      const result = await work(executor)
      await client.query('COMMIT')
      client.release()
      return result
    } catch (error) {
      // Closing the connection makes the server roll back, even when the connection itself is broken.
      client.release(true)
      throw toRemoteError(error)
    }
  }

  async close(): Promise<void> {
    await this.pool.end()
  }
}
