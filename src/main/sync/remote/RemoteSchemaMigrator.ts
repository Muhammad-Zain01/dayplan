import { RemoteError } from './RemoteError'
import { REMOTE_MIGRATIONS, type RemoteMigration } from './remoteMigrations'
import type { SqlClient, SqlExecutor } from './SqlClient'

const ADVISORY_LOCK_KEY = 738_412_905
const MARKER_KEY = 'project_marker'

/**
 * Keeps the tables private: only the owner can read them, and Supabase's public API roles get nothing.
 * The roles don't exist on a plain Postgres server.
 */
const LOCK_DOWN = `
  DO $$
  DECLARE item record; public_role text;
  BEGIN
    FOR item IN SELECT tablename FROM pg_tables WHERE schemaname = 'dayplan' LOOP
      EXECUTE format('ALTER TABLE dayplan.%I ENABLE ROW LEVEL SECURITY', item.tablename);
    END LOOP;
    REVOKE ALL ON SCHEMA dayplan FROM PUBLIC;
    REVOKE ALL ON ALL TABLES IN SCHEMA dayplan FROM PUBLIC;
    FOREACH public_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = public_role) THEN
        EXECUTE format('REVOKE ALL ON SCHEMA dayplan FROM %I', public_role);
        EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA dayplan FROM %I', public_role);
      END IF;
    END LOOP;
  END $$`

export interface RemoteProject {
  /** 0 when the project has no backup yet. */
  schemaVersion: number
  /** Identifies this Supabase project's backup. */
  marker: string | null
}

export class RemoteSchemaMigrator {
  constructor(private readonly migrations: readonly RemoteMigration[] = REMOTE_MIGRATIONS) {}

  get latestVersion(): number {
    return this.migrations.at(-1)?.version ?? 0
  }

  /** Looks at the project without changing anything. */
  async inspect(client: SqlClient): Promise<RemoteProject> {
    return client.transaction(async (transaction) => {
      const schemaVersion = await this.currentVersion(transaction)
      if (schemaVersion > this.latestVersion) throw new RemoteError('schema_too_new')
      return { schemaVersion, marker: schemaVersion === 0 ? null : await this.readMarker(transaction) }
    }, { readOnly: true })
  }

  /** Creates or upgrades the backup tables. `newMarker` is only used when the project has no marker. */
  async migrate(client: SqlClient, newMarker: string): Promise<RemoteProject> {
    return client.transaction(async (transaction) => {
      // Two computers can't prepare the same project at once.
      await transaction.query('SELECT pg_advisory_xact_lock($1)', [ADVISORY_LOCK_KEY])
      const version = await this.currentVersion(transaction)
      if (version > this.latestVersion) throw new RemoteError('schema_too_new')
      if (version === 0) await this.createSchema(transaction)
      const pending = this.migrations.filter((migration) => migration.version > version)
      for (const migration of pending) {
        for (const statement of migration.statements) await transaction.query(statement)
        await transaction.query('INSERT INTO dayplan.schema_migrations (version) VALUES ($1)', [migration.version])
      }
      if (pending.length > 0) await transaction.query(LOCK_DOWN)
      await transaction.query('INSERT INTO dayplan.meta (key, value) VALUES ($1, $2) ON CONFLICT (key) DO NOTHING', [MARKER_KEY, newMarker])
      return { schemaVersion: this.latestVersion, marker: await this.readMarker(transaction) }
    })
  }

  private async currentVersion(transaction: SqlExecutor): Promise<number> {
    const [found] = await transaction.query<{ present: boolean }>(`
      SELECT EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'dayplan' AND tablename = 'schema_migrations') AS present`)
    if (!found?.present) return 0
    const [row] = await transaction.query<{ version: number }>('SELECT COALESCE(MAX(version), 0)::integer AS version FROM dayplan.schema_migrations')
    return row?.version ?? 0
  }

  private async createSchema(transaction: SqlExecutor): Promise<void> {
    // CREATE SCHEMA IF NOT EXISTS needs database-wide rights even when the schema is already there.
    const existing = await transaction.query("SELECT 1 FROM pg_namespace WHERE nspname = 'dayplan'")
    if (existing.length === 0) await transaction.query('CREATE SCHEMA dayplan')
    await transaction.query(`CREATE TABLE IF NOT EXISTS dayplan.schema_migrations (
      version integer PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now()
    )`)
  }

  private async readMarker(transaction: SqlExecutor): Promise<string | null> {
    const [row] = await transaction.query<{ value: string }>('SELECT value FROM dayplan.meta WHERE key = $1', [MARKER_KEY])
    return row?.value ?? null
  }
}
