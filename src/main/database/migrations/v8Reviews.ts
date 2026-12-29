import type { DatabaseMigration } from './types'

export const reviewsMigration: DatabaseMigration = {
  version: 8,
  apply(database) {
    database.exec(`
      CREATE TABLE period_reviews (
        id TEXT PRIMARY KEY,
        workspace_id TEXT NOT NULL REFERENCES workspaces(id),
        period_type TEXT NOT NULL CHECK (period_type IN ('week', 'month', 'year')),
        period_start TEXT NOT NULL,
        period_end TEXT NOT NULL,
        goals_total INTEGER NOT NULL CHECK (goals_total >= 0),
        goals_completed INTEGER NOT NULL CHECK (goals_completed >= 0 AND goals_completed <= goals_total),
        completed_at TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT
      );
      CREATE UNIQUE INDEX period_reviews_unique ON period_reviews(workspace_id, period_type, period_start) WHERE deleted_at IS NULL;
      CREATE TABLE period_review_items (
        id TEXT PRIMARY KEY,
        review_id TEXT NOT NULL REFERENCES period_reviews(id),
        goal_id TEXT NOT NULL REFERENCES goals(id),
        final_value REAL NOT NULL,
        target_value REAL NOT NULL,
        outcome TEXT NOT NULL CHECK (outcome IN ('done', 'not_done')),
        next_action TEXT CHECK (next_action IN ('carry', 'drop')),
        carried_goal_id TEXT REFERENCES goals(id),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT,
        CHECK ((outcome = 'done' AND next_action IS NULL) OR (outcome = 'not_done' AND next_action IS NOT NULL))
      );
      CREATE INDEX period_review_items_review ON period_review_items(review_id);
    `)
  },
}
