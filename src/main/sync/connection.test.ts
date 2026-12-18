import { rootCertificates } from 'node:tls'
import { X509Certificate } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CONNECTION_STRING, SECRET_PASSWORD, SyncFixture } from '../testing/syncFixtures'
import { parseConnectionString } from './connectionString'
import { loadTrustedCertificates } from './trustedCertificates'
import { RemoteError, toRemoteError } from './remote/RemoteError'
import type { SqlClient } from './remote/SqlClient'

describe('parseConnectionString', () => {
  it('reads every part and decodes the password', () => {
    expect(parseConnectionString(' postgresql://postgres.ref:p%40ss%2Fword@aws-0.pooler.supabase.com:5432/postgres?sslmode=require ')).toEqual({
      host: 'aws-0.pooler.supabase.com', port: 5432, user: 'postgres.ref', password: 'p@ss/word', database: 'postgres',
    })
    expect(parseConnectionString('postgres://u:p@db.example.com/postgres').port).toBe(5432)
  })

  it.each([
    ['https://u:hunter2@host/db', 'postgresql://'],
    ['postgresql://u@host/db', 'postgresql://'],
    ['postgresql://u:hunter2@host', 'postgresql://'],
    ['postgresql://u:hunter2@host:5432/', 'postgresql://'],
    ['postgresql://u:hunter2#x@host/db', 'postgresql://'],
    ['postgresql://u:hunter2%zz@host/db', 'percent-encoded'],
    ['postgresql://u:[YOUR-PASSWORD]@host/db', 'Replace [YOUR-PASSWORD]'],
    ['postgresql://u:hunter2@host:6543/db', 'Session pooler'],
    ['postgresql://u:hunter2@host/db?sslmode=disable', 'secure connections'],
    ['postgresql://u:hunter2@host/db?sslmode=ALLOW', 'secure connections'],
    ['postgresql://u:hunter2@host/db?sslmode=no-verify', 'secure connections'],
    [`postgresql://u:hunter2@host/${'d'.repeat(2048)}`, 'too long'],
  ])('rejects %s without repeating it', (value, message) => {
    const attempt = (): unknown => parseConnectionString(value)
    expect(attempt).toThrow(message)
    expect(attempt).not.toThrow('hunter2')
  })
})

describe('trusted certificates', () => {
  it('adds the bundled Supabase root, which is still valid', () => {
    const path = 'assets/certificates/supabase-root-2021-ca.crt'
    const trusted = loadTrustedCertificates(path)
    expect(trusted.length).toBeGreaterThan(rootCertificates.length / 2)
    const root = new X509Certificate(trusted.at(-1)!)
    expect(root.subject).toContain('CN=Supabase Root 2021 CA')
    expect(root.ca).toBe(true)
    expect(new Date(root.validTo).getFullYear()).toBe(2031)
  })
})

describe('toRemoteError', () => {
  it.each([
    [{ code: '28P01' }, 'auth_failed'],
    [{ code: 'ENOTFOUND' }, 'host_not_found'],
    [{ code: 'ENETUNREACH' }, 'network_unreachable'],
    [{ errors: [{ code: 'EHOSTUNREACH' }] }, 'network_unreachable'],
    [{ message: 'timeout expired' }, 'timed_out'],
    [{ code: '57014' }, 'timed_out'],
    [{ code: 'SELF_SIGNED_CERT_IN_CHAIN' }, 'tls_failed'],
    [{ code: 'CERT_HAS_EXPIRED' }, 'tls_failed'],
    [{ code: 'ERR_TLS_CERT_ALTNAME_INVALID' }, 'tls_failed'],
    [{ message: 'The server does not support SSL connections' }, 'tls_failed'],
    [{ code: 'XX000', message: 'Tenant or user not found' }, 'project_unavailable'],
    [{ code: '57P03' }, 'project_unavailable'],
    [{ message: 'Connection terminated unexpectedly' }, 'connection_lost'],
    [{ code: '53300' }, 'too_many_connections'],
    [{ code: '42501' }, 'permission_denied'],
    [{ code: '25006' }, 'storage_full'],
    [{ code: '23503' }, 'missing_parent'],
    [{ code: '23514' }, 'data_rejected'],
    [{ code: '42P01' }, 'schema_damaged'],
    [{ code: '3D000' }, 'database_not_found'],
    ['anything', 'unknown'],
    [null, 'unknown'],
  ])('maps %j to %s', (error, code) => {
    expect(toRemoteError(error).code).toBe(code)
  })

  it('drops the original message and details', () => {
    const original = Object.assign(new Error(`password authentication failed for ${SECRET_PASSWORD}`), { code: '28P01', detail: SECRET_PASSWORD })
    const error = toRemoteError(original)
    expect(`${error.message} ${error.stack} ${JSON.stringify(error)} ${String(error.cause)}`).not.toContain(SECRET_PASSWORD)
  })
})

describe('SupabaseConnectionService', () => {
  let fixture: SyncFixture
  const transaction = vi.fn<SqlClient['transaction']>()
  const close = vi.fn(async () => undefined)
  beforeEach(() => { fixture = new SyncFixture({ transaction, close } as SqlClient) })
  afterEach(() => fixture.cleanUp())

  it('stores the string and shows only the host and database', () => {
    expect(fixture.connection.getStatus()).toEqual({ configured: false, host: null, database: null, lastTestedAt: null })
    fixture.connection.save(CONNECTION_STRING)
    expect(fixture.connection.getStatus()).toEqual({ configured: true, host: 'pooler.example.test', database: 'postgres', lastTestedAt: null })
    expect(fixture.settings.get('supabase_connection')?.toString()).toBe(CONNECTION_STRING)
  })

  it('keeps the previous connection when the new one is invalid', () => {
    fixture.connection.save(CONNECTION_STRING)
    expect(() => fixture.connection.save('nonsense')).toThrow()
    expect(fixture.connection.getStatus().host).toBe('pooler.example.test')
  })

  it('tests the connection and reports a safe error', async () => {
    fixture.connection.save(CONNECTION_STRING)
    transaction.mockResolvedValueOnce({ schemaVersion: 0, marker: null })
    await fixture.connection.test()
    expect(fixture.connection.getStatus().lastTestedAt).not.toBeNull()
    transaction.mockRejectedValueOnce(Object.assign(new Error(SECRET_PASSWORD), { code: '28P01' }))
    await expect(fixture.connection.test()).rejects.toThrow(new RemoteError('auth_failed').message)
  })

  it('removes the string and closes the connection, but keeps the local data', async () => {
    fixture.connection.save(CONNECTION_STRING)
    transaction.mockResolvedValueOnce({ schemaVersion: 0, marker: null })
    await fixture.connection.test()
    const queued = fixture.outbox.countReady()
    fixture.connection.disconnect()
    expect(fixture.settings.get('supabase_connection')).toBeUndefined()
    expect(close).toHaveBeenCalledOnce()
    expect(fixture.connection.getStatus().configured).toBe(false)
    expect(fixture.outbox.countReady()).toBe(queued)
  })
})
