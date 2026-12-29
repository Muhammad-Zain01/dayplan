import type { DatabaseMigration } from './types'

/**
 * Adds checklist goals. SQLite can't widen a CHECK rule, so the measure column is rebuilt. Change times
 * stay as they are and nothing new is queued, because Supabase gets the same columns by its own upgrade.
 */
export const goalChecklistsMigration: DatabaseMigration = {
  version: 13,
  apply(database) {
    const queued = database.prepare("SELECT row_id FROM sync_outbox WHERE table_name = 'goals'").pluck().all() as string[]
    database.exec(`
      ALTER TABLE goals ADD COLUMN checklist TEXT;
      ALTER TABLE goal_progress_entries ADD COLUMN item_id TEXT;
      ALTER TABLE goals ADD COLUMN next_measure TEXT NOT NULL DEFAULT 'number' CHECK (next_measure IN ('number', 'percentage', 'stages', 'checklist'));
      UPDATE goals SET next_measure = measure WHERE measure <> 'number';
      ALTER TABLE goals DROP COLUMN measure;
      ALTER TABLE goals RENAME COLUMN next_measure TO measure;
    `)
    database.prepare("DELETE FROM sync_outbox WHERE table_name = 'goals' AND row_id NOT IN (SELECT value FROM json_each(?))").run(JSON.stringify(queued))
  },
}
