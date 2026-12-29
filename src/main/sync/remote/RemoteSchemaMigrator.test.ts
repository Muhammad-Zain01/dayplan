import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { TestRemote } from '../../testing/testRemote'
import { SYNCED_TABLES } from '../syncedTables'
import { REMOTE_MIGRATIONS } from './remoteMigrations'
import { RemoteSchemaMigrator } from './RemoteSchemaMigrator'

const MARKER = '00000000-0000-4000-8000-0000000000aa'
const OTHER_MARKER = '00000000-0000-4000-8000-0000000000bb'
let remote: TestRemote
beforeAll(async () => { remote = await TestRemote.create() })
afterAll(() => remote.dispose())
afterEach(() => remote.reset())

describe('RemoteSchemaMigrator', () => {
  it('creates the backup once and keeps its marker', async () => {
    const migrator = new RemoteSchemaMigrator()
    expect(await migrator.inspect(remote)).toEqual({ schemaVersion: 0, marker: null })
    expect(await migrator.migrate(remote, MARKER)).toEqual({ schemaVersion: 5, marker: MARKER })
    expect(await migrator.migrate(remote, OTHER_MARKER)).toEqual({ schemaVersion: 5, marker: MARKER })
    expect(await migrator.inspect(remote)).toEqual({ schemaVersion: 5, marker: MARKER })
  })

  it('applies later versions in order and only once', async () => {
    await new RemoteSchemaMigrator().migrate(remote, MARKER)
    const migrator = new RemoteSchemaMigrator([
      ...REMOTE_MIGRATIONS,
      { version: 6, statements: ['CREATE TABLE dayplan.later (id integer)'] },
      { version: 7, statements: ['ALTER TABLE dayplan.later ADD COLUMN extra text'] },
    ])
    await migrator.migrate(remote, MARKER)
    await migrator.migrate(remote, MARKER)
    expect(await remote.admin('SELECT version FROM dayplan.schema_migrations ORDER BY version')).toEqual([{ version: 1 }, { version: 2 }, { version: 3 }, { version: 4 }, { version: 5 }, { version: 6 }, { version: 7 }])
    await expect(new RemoteSchemaMigrator().inspect(remote)).rejects.toMatchObject({ code: 'schema_too_new' })
    await expect(new RemoteSchemaMigrator().migrate(remote, MARKER)).rejects.toMatchObject({ code: 'schema_too_new' })
  })

  it('changes nothing when a migration fails', async () => {
    const broken = new RemoteSchemaMigrator([...REMOTE_MIGRATIONS, { version: 6, statements: ['SELECT broken'] }])
    await expect(broken.migrate(remote, MARKER)).rejects.toMatchObject({ code: 'schema_damaged' })
    expect(await remote.admin("SELECT 1 FROM pg_namespace WHERE nspname = 'dayplan'")).toEqual([])
  })

  it('works in a schema prepared for a dedicated role', async () => {
    await remote.admin('CREATE SCHEMA dayplan')
    await expect(new RemoteSchemaMigrator().migrate(remote, MARKER)).resolves.toMatchObject({ schemaVersion: 5 })
  })

  it('keeps the tables private', async () => {
    await new RemoteSchemaMigrator().migrate(remote, MARKER)
    const tables = await remote.admin<{ tablename: string; rowsecurity: boolean }>("SELECT tablename, rowsecurity FROM pg_tables WHERE schemaname = 'dayplan'")
    expect(tables).toHaveLength(SYNCED_TABLES.length + 3)
    expect(tables.filter((table) => !table.rowsecurity)).toEqual([])
    expect(await remote.admin("SELECT policyname FROM pg_policies WHERE schemaname = 'dayplan'")).toEqual([])
    for (const role of ['anon', 'authenticated']) {
      expect(await remote.admin(`SELECT has_schema_privilege('${role}', 'dayplan', 'USAGE') AS allowed`)).toEqual([{ allowed: false }])
      for (const { tablename } of tables) {
        expect(await remote.admin(`SELECT has_table_privilege('${role}', 'dayplan.${tablename}', 'SELECT,INSERT,UPDATE,DELETE') AS allowed`), tablename).toEqual([{ allowed: false }])
      }
    }
  })

  it('has every synced column with the declared type', async () => {
    await new RemoteSchemaMigrator().migrate(remote, MARKER)
    const typeNames: Record<string, string> = { timestamptz: 'timestamp with time zone' }
    for (const table of SYNCED_TABLES) {
      const columns = await remote.admin<{ column_name: string; data_type: string }>('SELECT column_name, data_type FROM information_schema.columns WHERE table_schema = $1 AND table_name = $2', ['dayplan', table.name])
      const actual = Object.fromEntries(columns.map((column) => [column.column_name, column.data_type]))
      for (const column of table.columns) expect(actual[column.name], `${table.name}.${column.name}`).toBe(typeNames[column.type] ?? column.type)
      expect(columns).toHaveLength(table.columns.length + 2)
    }
  })
})
