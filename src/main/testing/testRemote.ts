import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'
import { Pool } from 'pg'
import { PgSqlClient } from '../sync/remote/PgSqlClient'
import { toRemoteError } from '../sync/remote/RemoteError'
import type { SqlClient, SqlExecutor, SqlRow, TransactionOptions } from '../sync/remote/SqlClient'

interface Engine {
  client: SqlClient
  admin: <Row extends SqlRow>(text: string, params: readonly unknown[]) => Promise<Row[]>
  dispose: () => Promise<void>
}

class PgliteClient implements SqlClient {
  constructor(private readonly database: PGlite) {}

  async transaction<T>(work: (transaction: SqlExecutor) => Promise<T>, options: TransactionOptions = {}): Promise<T> {
    try {
      return await this.database.transaction(async (transaction) => {
        if (options.readOnly) await transaction.query('SET TRANSACTION READ ONLY')
        return work({ query: async <Row extends SqlRow>(text: string, params: readonly unknown[] = []) => (await transaction.query<Row>(text, [...params])).rows })
      })
    } catch (error) {
      throw toRemoteError(error)
    }
  }

  async close(): Promise<void> {
    return undefined
  }
}

async function createPglite(): Promise<Engine> {
  const database = await PGlite.create()
  return {
    client: new PgliteClient(database),
    admin: async <Row extends SqlRow>(text: string, params: readonly unknown[]) => (await database.query<Row>(text, [...params])).rows,
    dispose: () => database.close(),
  }
}

/** A new database on a real server, used through the same client class as the app. */
async function createPostgres(url: string): Promise<Engine> {
  const server = new Pool({ connectionString: url, max: 1 })
  const name = `dayplan_test_${randomUUID().replaceAll('-', '')}`
  await server.query(`CREATE DATABASE ${name}`)
  const target = new URL(url)
  target.pathname = `/${name}`
  const admin = new Pool({ connectionString: target.href, max: 1 })
  const client = new PgSqlClient({ connectionString: target.href })
  return {
    client,
    admin: async <Row extends SqlRow>(text: string, params: readonly unknown[]) => (await admin.query<Row>(text, [...params])).rows,
    dispose: async () => {
      await Promise.all([client.close(), admin.end()])
      await server.query(`DROP DATABASE ${name}`)
      await server.end()
    },
  }
}

/**
 * Stands in for a Supabase project. It runs the real SQL in an in-process Postgres, or on the server
 * in DAYPLAN_TEST_POSTGRES_URL when that is set.
 */
export class TestRemote implements SqlClient {
  /** Called before each statement. Throw here to simulate a failure. */
  beforeQuery: (text: string) => void | Promise<void> = () => undefined
  statements = 0

  private constructor(private readonly engine: Engine) {}

  static async create(): Promise<TestRemote> {
    const url = process.env.DAYPLAN_TEST_POSTGRES_URL
    const remote = new TestRemote(url ? await createPostgres(url) : await createPglite())
    // Supabase's public API roles. A shared server may already have them.
    for (const role of ['anon', 'authenticated']) {
      await remote.admin(`DO $$ BEGIN CREATE ROLE ${role}; EXCEPTION WHEN duplicate_object OR unique_violation THEN NULL; END $$`)
    }
    return remote
  }

  transaction<T>(work: (transaction: SqlExecutor) => Promise<T>, options?: TransactionOptions): Promise<T> {
    return this.engine.client.transaction((transaction) => work({
      query: async (text, params) => {
        this.statements += 1
        await this.beforeQuery(text)
        return transaction.query(text, params)
      },
    }), options)
  }

  /** Reads or changes the backup directly, as someone using the Supabase dashboard would. */
  admin<Row extends SqlRow>(text: string, params: readonly unknown[] = []): Promise<Row[]> {
    return this.engine.admin<Row>(text, params)
  }

  async reset(): Promise<void> {
    this.beforeQuery = () => undefined
    await this.admin('DROP SCHEMA IF EXISTS dayplan CASCADE')
  }

  async close(): Promise<void> {
    return undefined
  }

  dispose(): Promise<void> {
    return this.engine.dispose()
  }
}
