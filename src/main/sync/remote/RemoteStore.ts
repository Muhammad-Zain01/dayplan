import { syncedTable, type SyncedTable, type SyncedTableName } from '../syncedTables'
import type { SqlClient, SqlExecutor } from './SqlClient'

export type SyncRow = Record<string, unknown> & { id: string }
export type SyncBatch = ReadonlyMap<SyncedTableName, readonly SyncRow[]>

export interface UploadCounts {
  uploaded: Partial<Record<SyncedTableName, number>>
  /** IDs of records that are newer in Supabase and were left alone. */
  refused: Set<string>
}

export interface DeviceInfo {
  id: string
  platform: string
  appVersion: string
}

function recordset(table: SyncedTable): string {
  return `jsonb_to_recordset($1::jsonb) AS r(${table.columns.map((column) => `${column.name} ${column.type}`).join(', ')})`
}

function upsertSql(table: SyncedTable): string {
  const names = table.columns.map((column) => column.name)
  const changes = names.filter((name) => name !== 'id').map((name) => `${name} = EXCLUDED.${name}`)
  return `
    INSERT INTO dayplan.${table.name} AS stored (${names.join(', ')}, source_device_id, synced_at)
    SELECT ${names.map((name) => `r.${name}`).join(', ')}, $2::uuid, now() FROM ${recordset(table)}
    ON CONFLICT (id) DO UPDATE SET ${changes.join(', ')}, source_device_id = EXCLUDED.source_device_id, synced_at = now()
    WHERE stored.updated_at < EXCLUDED.updated_at
    RETURNING id`
}

/** Writes to the backup. An upload never replaces a record that is newer in Supabase. */
export class RemoteStore {
  constructor(private readonly client: SqlClient) {}

  /** Uploads one batch in a single transaction: everything in it arrives, or nothing does. */
  async upload(batch: SyncBatch, deviceId: string): Promise<UploadCounts> {
    return this.client.transaction(async (transaction) => {
      const counts: UploadCounts = { uploaded: {}, refused: new Set() }
      for (const [name, rows] of batch) {
        if (rows.length === 0) continue
        const table = syncedTable(name)
        const payload = JSON.stringify(rows)
        const written = await transaction.query<{ id: string }>(upsertSql(table), [payload, deviceId])
        counts.uploaded[name] = written.length
        if (written.length < rows.length) for (const id of await this.findNewer(transaction, table, payload)) counts.refused.add(id)
      }
      return counts
    })
  }

  async recordDevice(device: DeviceInfo): Promise<void> {
    await this.client.transaction((transaction) => transaction.query(`
      INSERT INTO dayplan.devices (id, platform, app_version, last_sync_at) VALUES ($1, $2, $3, now())
      ON CONFLICT (id) DO UPDATE SET platform = EXCLUDED.platform, app_version = EXCLUDED.app_version, last_sync_at = now()
    `, [device.id, device.platform, device.appVersion]))
  }

  private async findNewer(transaction: SqlExecutor, table: SyncedTable, payload: string): Promise<string[]> {
    const rows = await transaction.query<{ id: string }>(`
      SELECT stored.id FROM ${recordset(table)}
      JOIN dayplan.${table.name} stored ON stored.id = r.id WHERE stored.updated_at > r.updated_at`, [payload])
    return rows.map((row) => row.id)
  }
}
