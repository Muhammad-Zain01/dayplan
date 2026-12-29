import type { DatabaseMigration } from './types'

export const goalsMigration: DatabaseMigration = {
  version: 7,
  apply(database) {
    database.exec(`
      CREATE TABLE goals (
        id TEXT PRIMARY KEY,
        workspace_id TEXT NOT NULL REFERENCES workspaces(id),
        period_type TEXT NOT NULL CHECK (period_type IN ('week', 'month', 'year')),
        period_start TEXT NOT NULL,
        title TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 120),
        target_value REAL NOT NULL CHECK (target_value > 0 AND target_value <= 1000000),
        unit TEXT NOT NULL CHECK (length(trim(unit)) BETWEEN 1 AND 24),
        priority INTEGER NOT NULL CHECK (priority BETWEEN 1 AND 4),
        deadline TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('active', 'completed', 'missed', 'dropped', 'carried')),
        completed_at TEXT,
        parent_goal_id TEXT REFERENCES goals(id),
        carried_from_goal_id TEXT REFERENCES goals(id),
        reviewed_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT
      );
      CREATE INDEX goals_workspace_period ON goals(workspace_id, period_type, period_start) WHERE deleted_at IS NULL;
      CREATE INDEX goals_workspace_updated ON goals(workspace_id, updated_at);
      CREATE TABLE goal_progress_entries (
        id TEXT PRIMARY KEY,
        goal_id TEXT NOT NULL REFERENCES goals(id),
        amount REAL NOT NULL CHECK (amount > 0 AND amount <= 1000000),
        note TEXT CHECK (note IS NULL OR length(note) <= 280),
        recorded_on TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT
      );
      CREATE INDEX goal_progress_goal ON goal_progress_entries(goal_id) WHERE deleted_at IS NULL;
    `)
  },
}
