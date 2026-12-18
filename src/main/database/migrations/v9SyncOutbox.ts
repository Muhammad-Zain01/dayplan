import { randomUUID } from 'node:crypto'
import type { DatabaseMigration } from './types'

const TABLES = ['workspaces', 'task_templates', 'focus_sessions', 'focus_intervals', 'goals', 'goal_progress_entries', 'period_reviews', 'period_review_items'] as const

/** Heartbeats only touch `last_heartbeat_at`, so they never queue a running session again. */
const UPDATE_COLUMNS: Partial<Record<typeof TABLES[number], string>> = {
  focus_sessions: 'OF status, actual_seconds, target_seconds, ended_at, updated_at, deleted_at',
}

const queueChange = (table: string): string => `
  UPDATE sync_sequence SET value = value + 1 WHERE id = 1;
  INSERT INTO sync_outbox (table_name, row_id, change_seq)
  VALUES ('${table}', NEW.id, (SELECT value FROM sync_sequence WHERE id = 1))
  ON CONFLICT (table_name, row_id) DO UPDATE SET change_seq = excluded.change_seq;`

export const syncOutboxMigration: DatabaseMigration = {
  version: 9,
  apply(database) {
    database.exec(`
      CREATE TABLE sync_outbox (
        table_name TEXT NOT NULL,
        row_id TEXT NOT NULL,
        change_seq INTEGER NOT NULL,
        PRIMARY KEY (table_name, row_id)
      );
      CREATE INDEX sync_outbox_change_seq ON sync_outbox(change_seq);
      CREATE TABLE sync_sequence (id INTEGER PRIMARY KEY CHECK (id = 1), value INTEGER NOT NULL);
      INSERT INTO sync_sequence (id, value) VALUES (1, 0);
      CREATE TABLE sync_state (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        device_id TEXT NOT NULL,
        project_marker TEXT,
        remote_schema_version INTEGER,
        initial_sync_completed_at TEXT,
        last_attempt_at TEXT,
        last_success_at TEXT,
        last_error_code TEXT,
        connection_tested_at TEXT,
        consecutive_failures INTEGER NOT NULL DEFAULT 0
      );
    `)
    database.prepare('INSERT INTO sync_state (id, device_id) VALUES (1, ?)').run(randomUUID())
    for (const table of TABLES) {
      database.exec(`
        INSERT INTO sync_outbox (table_name, row_id, change_seq)
        SELECT '${table}', id, (SELECT value FROM sync_sequence WHERE id = 1) + ROW_NUMBER() OVER (ORDER BY rowid) FROM ${table};
        UPDATE sync_sequence SET value = (SELECT COALESCE(MAX(change_seq), 0) FROM sync_outbox) WHERE id = 1;
        CREATE TRIGGER sync_${table}_insert AFTER INSERT ON ${table} BEGIN ${queueChange(table)} END;
        CREATE TRIGGER sync_${table}_update AFTER UPDATE ${UPDATE_COLUMNS[table] ?? ''} ON ${table} BEGIN ${queueChange(table)} END;
      `)
    }
  },
}
