import type { DatabaseMigration } from './types'

export const focusHistoryMigration: DatabaseMigration = {
  version: 2,
  apply(database) {
    database.exec(`
      CREATE TABLE focus_sessions (
        id TEXT PRIMARY KEY,
        kind TEXT NOT NULL CHECK (kind IN ('focus', 'break')),
        status TEXT NOT NULL CHECK (status IN ('running', 'paused', 'completed', 'ended_early')),
        target_seconds INTEGER NOT NULL CHECK (target_seconds > 0),
        actual_seconds INTEGER NOT NULL DEFAULT 0 CHECK (actual_seconds >= 0),
        started_at TEXT NOT NULL,
        ended_at TEXT,
        last_heartbeat_at TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE UNIQUE INDEX focus_sessions_single_active
        ON focus_sessions((1)) WHERE status IN ('running', 'paused');
      CREATE INDEX focus_sessions_kind_status_started
        ON focus_sessions(kind, status, started_at);
      CREATE TABLE focus_intervals (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL REFERENCES focus_sessions(id) ON DELETE CASCADE,
        started_at TEXT NOT NULL,
        ended_at TEXT,
        actual_seconds INTEGER CHECK (actual_seconds IS NULL OR actual_seconds >= 0)
      );
      CREATE UNIQUE INDEX focus_intervals_single_open
        ON focus_intervals(session_id) WHERE ended_at IS NULL;
      CREATE INDEX focus_intervals_started_ended
        ON focus_intervals(started_at, ended_at);
    `)
  },
}
