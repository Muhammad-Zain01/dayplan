export const SYNCED_TABLE_NAMES = [
  'workspaces', 'task_templates', 'focus_sessions', 'focus_intervals', 'goals', 'goal_progress_entries', 'period_reviews', 'period_review_items',
] as const
export type SyncedTableName = typeof SYNCED_TABLE_NAMES[number]

type RemoteType = 'uuid' | 'text' | 'timestamptz' | 'date' | 'integer' | 'numeric' | 'jsonb'

export interface SyncedColumn {
  /** Column name in Supabase. */
  name: string
  type: RemoteType
  /** SQLite expression, when it is not simply the column of the same name. */
  local?: string
  /** The synced table this column points to. */
  references?: SyncedTableName
}

export interface SyncedTable {
  name: SyncedTableName
  columns: readonly SyncedColumn[]
}

const id: SyncedColumn = { name: 'id', type: 'uuid' }
const workspaceId: SyncedColumn = { name: 'workspace_id', type: 'uuid', references: 'workspaces' }
const createdAt: SyncedColumn = { name: 'created_at', type: 'timestamptz' }
const updatedAt: SyncedColumn = { name: 'updated_at', type: 'timestamptz' }
const deletedAt: SyncedColumn = { name: 'deleted_at', type: 'timestamptz' }

/**
 * Everything the backup contains, parents before children. Settings, the Todoist token, and the
 * Supabase connection string are deliberately not here and never leave this computer.
 */
export const SYNCED_TABLES: readonly SyncedTable[] = [
  {
    name: 'workspaces',
    columns: [id, { name: 'name', type: 'text' }, { name: 'onboarding_completed_at', type: 'timestamptz' }, { name: 'archived_at', type: 'timestamptz' }, createdAt, updatedAt, deletedAt],
  },
  {
    name: 'task_templates',
    columns: [id, workspaceId, { name: 'name', type: 'text' }, { name: 'tasks', type: 'jsonb', local: 'tasks_json' }, createdAt, updatedAt, deletedAt],
  },
  {
    name: 'focus_sessions',
    columns: [
      id, workspaceId, { name: 'activity', type: 'text' }, { name: 'task_id', type: 'text' }, { name: 'kind', type: 'text' }, { name: 'status', type: 'text' }, { name: 'target_seconds', type: 'integer' }, { name: 'actual_seconds', type: 'integer' },
      { name: 'started_at', type: 'timestamptz' }, { name: 'ended_at', type: 'timestamptz' }, { name: 'last_heartbeat_at', type: 'timestamptz' }, createdAt,
      // An older Dayplan process can still write rows without `updated_at` during an upgrade.
      { ...updatedAt, local: 'COALESCE(updated_at, ended_at, last_heartbeat_at, created_at)' }, deletedAt,
    ],
  },
  {
    name: 'focus_intervals',
    columns: [
      id, { name: 'session_id', type: 'uuid', references: 'focus_sessions' }, { name: 'started_at', type: 'timestamptz' }, { name: 'ended_at', type: 'timestamptz' },
      { name: 'actual_seconds', type: 'integer' }, { ...updatedAt, local: 'COALESCE(updated_at, ended_at, started_at)' }, { ...deletedAt, local: 'NULL' },
    ],
  },
  {
    name: 'goals',
    columns: [
      id, workspaceId, { name: 'period_type', type: 'text' }, { name: 'period_start', type: 'date' }, { name: 'title', type: 'text' }, { name: 'target_value', type: 'numeric' },
      { name: 'unit', type: 'text' }, { name: 'goal_type', type: 'text' }, { name: 'measure', type: 'text' }, { name: 'stages', type: 'text' }, { name: 'checklist', type: 'text' }, { name: 'deadline', type: 'date' }, { name: 'status', type: 'text' }, { name: 'completed_at', type: 'timestamptz' },
      { name: 'parent_goal_id', type: 'uuid', references: 'goals' }, { name: 'carried_from_goal_id', type: 'uuid', references: 'goals' }, { name: 'reviewed_at', type: 'timestamptz' },
      createdAt, updatedAt, deletedAt,
    ],
  },
  {
    name: 'goal_progress_entries',
    columns: [
      id, { name: 'goal_id', type: 'uuid', references: 'goals' }, { name: 'item_id', type: 'uuid' }, { name: 'amount', type: 'numeric' }, { name: 'note', type: 'text' }, { name: 'recorded_on', type: 'date' },
      createdAt, updatedAt, deletedAt,
    ],
  },
  {
    name: 'period_reviews',
    columns: [
      id, workspaceId, { name: 'period_type', type: 'text' }, { name: 'period_start', type: 'date' }, { name: 'period_end', type: 'date' }, { name: 'goals_total', type: 'integer' },
      { name: 'goals_completed', type: 'integer' }, { name: 'completed_at', type: 'timestamptz' }, createdAt, updatedAt, deletedAt,
    ],
  },
  {
    name: 'period_review_items',
    columns: [
      id, { name: 'review_id', type: 'uuid', references: 'period_reviews' }, { name: 'goal_id', type: 'uuid', references: 'goals' }, { name: 'final_value', type: 'numeric' },
      { name: 'target_value', type: 'numeric' }, { name: 'outcome', type: 'text' }, { name: 'next_action', type: 'text' }, { name: 'carried_goal_id', type: 'uuid', references: 'goals' },
      createdAt, updatedAt, deletedAt,
    ],
  },
]

export function localExpression(column: SyncedColumn): string {
  return column.local ?? column.name
}

export function syncedTable(name: SyncedTableName): SyncedTable {
  const table = SYNCED_TABLES.find((candidate) => candidate.name === name)
  if (!table) throw new Error('Unknown synced table.')
  return table
}
