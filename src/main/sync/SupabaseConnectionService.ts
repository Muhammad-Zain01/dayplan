import type { SupabaseConnectionStatus } from '../../shared/domain'
import type { SettingsRepository } from '../settings/SettingsRepository'
import { parseConnectionString, type ConnectionDetails } from './connectionString'
import { RemoteError, toRemoteError } from './remote/RemoteError'
import type { RemoteSchemaMigrator } from './remote/RemoteSchemaMigrator'
import type { SqlClient } from './remote/SqlClient'
import type { SyncStateRepository } from './SyncStateRepository'

export type SqlClientFactory = (connection: ConnectionDetails) => SqlClient

/** Owns the Supabase connection string. It is read and written only here and never leaves the main process. */
export class SupabaseConnectionService {
  private client: SqlClient | null = null

  constructor(
    private readonly settings: SettingsRepository,
    private readonly state: SyncStateRepository,
    private readonly schema: RemoteSchemaMigrator,
    private readonly createClient: SqlClientFactory,
    private readonly clock: () => Date = () => new Date(),
  ) {}

  isConfigured(): boolean {
    return this.settings.get('supabase_connection') !== undefined
  }

  getStatus(): SupabaseConnectionStatus {
    const connection = this.readConnection()
    return {
      configured: this.isConfigured(),
      host: connection?.host ?? null,
      database: connection?.database ?? null,
      lastTestedAt: this.state.get().connectionTestedAt,
    }
  }

  save(connectionString: string): void {
    parseConnectionString(connectionString)
    this.closeClient()
    this.settings.set('supabase_connection', Buffer.from(connectionString.trim(), 'utf8'))
    this.state.clearConnection()
  }

  /** Opens a connection and reads the backup version without changing anything in Supabase. */
  async test(): Promise<void> {
    try {
      await this.schema.inspect(this.getClient())
      this.state.recordConnectionTest(this.clock())
    } catch (error) {
      throw toRemoteError(error)
    }
  }

  /** Forgets the connection. Data on this computer and in Supabase stays as it is. */
  disconnect(): void {
    this.settings.remove('supabase_connection')
    this.state.clearConnection()
    this.closeClient()
  }

  getClient(): SqlClient {
    if (this.client) return this.client
    const connection = this.readConnection()
    if (!connection) throw new RemoteError('auth_failed')
    this.client = this.createClient(connection)
    return this.client
  }

  /** Doesn't wait: closing must never hold up quitting the app. */
  closeClient(): void {
    const client = this.client
    this.client = null
    void client?.close().catch(() => undefined)
  }

  private readConnection(): ConnectionDetails | null {
    const stored = this.settings.get('supabase_connection')?.toString('utf8')
    if (!stored) return null
    try {
      return parseConnectionString(stored)
    } catch {
      return null
    }
  }
}
