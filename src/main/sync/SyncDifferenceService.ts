import type Database from 'better-sqlite3'
import type { DifferenceCategory, DifferenceCounts, SyncDifferenceReport, SyncTableDifference } from '../../shared/domain'
import type { GoalSyncRepository } from './goals/GoalSyncRepository'
import { RemoteError } from './remote/RemoteError'
import type { RemoteSchemaMigrator } from './remote/RemoteSchemaMigrator'
import type { SqlClient } from './remote/SqlClient'
import type { SupabaseConnectionService } from './SupabaseConnectionService'
import type { SyncOutboxRepository } from './SyncOutboxRepository'
import type { SyncStateRepository } from './SyncStateRepository'
import { localExpression, SYNCED_TABLES, type SyncedTable, type SyncedTableName } from './syncedTables'

const PAGE_SIZE = 10_000
const SAMPLE_SIZE = 50
const FIRST_ID = '00000000-0000-0000-0000-000000000000'

/** Change times in milliseconds, so both databases compare the same way. */
interface RecordVersion {
  updatedAt: number
  deletedAt: number | null
}

interface TableComparison {
  name: SyncedTableName
  ids: Record<DifferenceCategory, string[]>
}

const noCounts = (): DifferenceCounts => ({ matching: 0, waiting: 0, missing: 0, only_remote: 0, older: 0, newer: 0 })

function categorize(local: RecordVersion | undefined, remote: RecordVersion | undefined, queued: boolean): DifferenceCategory {
  if (local && remote && local.updatedAt === remote.updatedAt && local.deletedAt === remote.deletedAt) return 'matching'
  if (queued) return 'waiting'
  if (!remote) return 'missing'
  if (!local) return 'only_remote'
  return local.updatedAt > remote.updatedAt ? 'older' : 'newer'
}

/** Compares record versions in both databases. It reads IDs and change times, never record contents. */
export class SyncDifferenceService {
  constructor(
    private readonly database: Database.Database,
    private readonly connection: SupabaseConnectionService,
    private readonly schema: RemoteSchemaMigrator,
    private readonly outbox: SyncOutboxRepository,
    private readonly state: SyncStateRepository,
    private readonly goalRows: GoalSyncRepository,
    private readonly pageSize = PAGE_SIZE,
    private readonly clock: () => Date = () => new Date(),
  ) {}

  async check(): Promise<SyncDifferenceReport> {
    const comparisons = await this.compare()
    const totals = noCounts()
    const tables = comparisons.map(({ name, ids }): SyncTableDifference => {
      const counts = noCounts()
      const samples: SyncTableDifference['samples'] = {}
      for (const category of Object.keys(counts) as DifferenceCategory[]) {
        counts[category] = ids[category].length
        totals[category] += ids[category].length
        if (category !== 'matching' && category !== 'waiting' && ids[category].length > 0) samples[category] = ids[category].slice(0, SAMPLE_SIZE)
      }
      return { table: name, counts, samples }
    })
    return { tables, totals, checkedAt: this.clock().toISOString() }
  }

  /** Queues records that are missing or older in Supabase. Records that only exist there, or are newer there, aren't queued. */
  async queueRepairs(): Promise<number> {
    let queued = 0
    for (const { name, ids } of await this.compare()) {
      const repairs = [...ids.missing, ...ids.older]
      // Otherwise the next sync would take a missing goal for one that was deleted in Supabase.
      this.goalRows.forgetSynced(ids.missing)
      if (repairs.length > 0) this.outbox.enqueue(name, repairs)
      queued += repairs.length
    }
    return queued
  }

  private async compare(): Promise<TableComparison[]> {
    const client = this.connection.getClient()
    const remote = await this.schema.inspect(client)
    // Another project's records would all look like differences.
    if (!remote.marker || remote.marker !== this.state.get().projectMarker) throw new RemoteError('not_backed_up')
    const comparisons: TableComparison[] = []
    for (const table of SYNCED_TABLES) comparisons.push(this.compareTable(table, await this.readRemote(client, table)))
    return comparisons
  }

  private compareTable(table: SyncedTable, remote: ReadonlyMap<string, RecordVersion>): TableComparison {
    // The queue is read together with the records, so a change made meanwhile shows as waiting.
    const { local, queued } = this.database.transaction(() => ({ local: this.readLocal(table), queued: this.outbox.queuedIds(table.name) }))()
    const ids: TableComparison['ids'] = { matching: [], waiting: [], missing: [], only_remote: [], older: [], newer: [] }
    for (const id of new Set([...local.keys(), ...remote.keys()])) {
      ids[categorize(local.get(id), remote.get(id), queued.has(id))].push(id)
    }
    return { name: table.name, ids }
  }

  private readLocal(table: SyncedTable): Map<string, RecordVersion> {
    const expression = (name: string): string => {
      const column = table.columns.find((candidate) => candidate.name === name)
      return column ? localExpression(column) : 'NULL'
    }
    const rows = this.database.prepare(`SELECT id, ${expression('updated_at')} AS updated_at, ${expression('deleted_at')} AS deleted_at FROM ${table.name}`)
      .all() as { id: string; updated_at: string; deleted_at: string | null }[]
    return new Map(rows.map((row) => [row.id, { updatedAt: new Date(row.updated_at).getTime(), deletedAt: row.deleted_at ? new Date(row.deleted_at).getTime() : null }]))
  }

  private async readRemote(client: SqlClient, table: SyncedTable): Promise<Map<string, RecordVersion>> {
    const milliseconds = (column: string): string => `floor(extract(epoch FROM ${column}) * 1000)::float8`
    return client.transaction(async (transaction) => {
      const versions = new Map<string, RecordVersion>()
      let after = FIRST_ID
      for (;;) {
        const page = await transaction.query<{ id: string; updated_at: number; deleted_at: number | null }>(`
          SELECT id, ${milliseconds('updated_at')} AS updated_at, ${milliseconds('deleted_at')} AS deleted_at
          FROM dayplan.${table.name} WHERE id > $1::uuid ORDER BY id LIMIT $2`, [after, this.pageSize])
        for (const row of page) versions.set(row.id, { updatedAt: row.updated_at, deletedAt: row.deleted_at })
        const last = page.at(-1)
        if (!last || page.length < this.pageSize) return versions
        after = last.id
      }
    }, { readOnly: true })
  }
}
