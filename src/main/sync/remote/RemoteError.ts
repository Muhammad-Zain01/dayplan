import type { SyncErrorCode } from '../../../shared/domain'

const MESSAGES: Record<SyncErrorCode, string> = {
  auth_failed: 'Supabase rejected the user name or password. Check the connection string.',
  host_not_found: 'The Supabase address could not be found. Check the connection string and your internet connection.',
  network_unreachable: 'Your network can’t reach this address. Use the Session pooler connection string from Supabase.',
  timed_out: 'Supabase took too long to answer. Dayplan will try again.',
  tls_failed: 'A secure connection to Supabase could not be verified, so nothing was sent.',
  project_unavailable: 'The Supabase project is paused or unavailable. Open it in the Supabase dashboard and resume it.',
  connection_lost: 'The connection to Supabase was interrupted. Dayplan will try again.',
  too_many_connections: 'Supabase has too many open connections right now. Dayplan will try again.',
  database_not_found: 'That database does not exist in your Supabase project. Check the connection string.',
  permission_denied: 'This Supabase user isn’t allowed to store Dayplan data. Use the postgres user or the role from the setup guide.',
  schema_too_new: 'Update Dayplan to keep syncing. Your backup was made by a newer version.',
  schema_damaged: 'The Dayplan tables in Supabase are missing or were changed. Nothing was uploaded.',
  missing_parent: 'Supabase is missing records that your changes depend on. Use Check differences, then Queue for upload.',
  data_rejected: 'Supabase did not accept some of your data. It stays safe on this computer.',
  storage_full: 'The Supabase project is out of space or read-only. Free up space, then try again.',
  not_backed_up: 'This workspace hasn’t been backed up yet.',
  unknown: 'Syncing with Supabase failed. Your data is safe on this computer.',
}

export function syncErrorMessage(code: SyncErrorCode): string {
  return MESSAGES[code]
}

/** A Supabase problem described only by a fixed message. The original error is dropped on purpose because it can hold credentials or record contents. */
export class RemoteError extends Error {
  constructor(readonly code: SyncErrorCode) {
    super(MESSAGES[code])
    this.name = 'RemoteError'
  }
}

const NETWORK_CODES: Record<string, SyncErrorCode> = {
  ENOTFOUND: 'host_not_found',
  EAI_AGAIN: 'host_not_found',
  ENETUNREACH: 'network_unreachable',
  EHOSTUNREACH: 'network_unreachable',
  EADDRNOTAVAIL: 'network_unreachable',
  ECONNREFUSED: 'project_unavailable',
  ETIMEDOUT: 'timed_out',
  ECONNRESET: 'connection_lost',
  EPIPE: 'connection_lost',
  DEPTH_ZERO_SELF_SIGNED_CERT: 'tls_failed',
  SELF_SIGNED_CERT_IN_CHAIN: 'tls_failed',
  UNABLE_TO_VERIFY_LEAF_SIGNATURE: 'tls_failed',
  UNABLE_TO_GET_ISSUER_CERT: 'tls_failed',
  UNABLE_TO_GET_ISSUER_CERT_LOCALLY: 'tls_failed',
  HOSTNAME_MISMATCH: 'tls_failed',
  EPROTO: 'tls_failed',
}

/** PostgreSQL SQLSTATE values, longest match first. */
const SQL_STATES: ReadonlyArray<readonly [prefix: string, code: SyncErrorCode]> = [
  ['57014', 'timed_out'],
  ['55P03', 'timed_out'],
  ['25P03', 'timed_out'],
  ['3D000', 'database_not_found'],
  ['42501', 'permission_denied'],
  ['25006', 'storage_full'],
  ['53300', 'too_many_connections'],
  ['53100', 'storage_full'],
  ['23503', 'missing_parent'],
  ['42P01', 'schema_damaged'],
  ['42703', 'schema_damaged'],
  ['42P10', 'schema_damaged'],
  ['42804', 'schema_damaged'],
  ['3F000', 'schema_damaged'],
  ['28', 'auth_failed'],
  ['57P', 'project_unavailable'],
  ['08', 'connection_lost'],
  ['22', 'data_rejected'],
  ['23', 'data_rejected'],
]

const MESSAGE_PATTERNS: ReadonlyArray<readonly [pattern: RegExp, code: SyncErrorCode]> = [
  [/tenant or user not found|tenant\/user .* not found|project.*(paused|not found)/i, 'project_unavailable'],
  [/max ?clients|too many (clients|connections)/i, 'too_many_connections'],
  [/does not support ssl|certificate|altname/i, 'tls_failed'],
  [/password authentication failed|sasl|scram/i, 'auth_failed'],
  [/timeout|timed out/i, 'timed_out'],
  [/connection terminated|connection ended|connection error|not queryable/i, 'connection_lost'],
]

export function toRemoteError(error: unknown): RemoteError {
  if (error instanceof RemoteError) return error
  const { code, message, errors } = (error ?? {}) as { code?: unknown; message?: unknown; errors?: unknown }
  // Node reports every address it tried when a host has several.
  if (Array.isArray(errors) && errors.length > 0 && typeof code !== 'string') return toRemoteError(errors[0])
  const text = typeof message === 'string' ? message : ''
  if (typeof code === 'string') {
    const network = NETWORK_CODES[code]
    if (network) return new RemoteError(network)
    if (code.startsWith('CERT_') || code.startsWith('ERR_TLS') || code.startsWith('ERR_SSL')) return new RemoteError('tls_failed')
    const state = /^[0-9A-Z]{5}$/.test(code) ? SQL_STATES.find(([prefix]) => code.startsWith(prefix)) : undefined
    if (state) return new RemoteError(state[1])
  }
  return new RemoteError(MESSAGE_PATTERNS.find(([pattern]) => pattern.test(text))?.[1] ?? 'unknown')
}
