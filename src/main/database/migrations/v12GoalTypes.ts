import type Database from 'better-sqlite3'
import type { DatabaseMigration } from './types'

const PRIMARY_PRIORITY = 4

/**
 * Replaces goal priority with a type and adds how a goal is measured. A linked goal without its own
 * supporting goals becomes supporting; the rest are primary (formerly P1) or secondary. Change times
 * stay as they are and nothing new is queued, because the Supabase upgrade converts its copy the same way.
 */
export const goalTypesMigration: DatabaseMigration = {
  version: 12,
  apply(database) {
    const queued = database.prepare("SELECT row_id FROM sync_outbox WHERE table_name = 'goals'").pluck().all() as string[]
    database.exec(`
      ALTER TABLE goals ADD COLUMN goal_type TEXT NOT NULL DEFAULT 'secondary' CHECK (goal_type IN ('primary', 'secondary', 'supporting'));
      ALTER TABLE goals ADD COLUMN measure TEXT NOT NULL DEFAULT 'number' CHECK (measure IN ('number', 'percentage', 'stages'));
      ALTER TABLE goals ADD COLUMN stages TEXT;
    `)
    database.exec(`
      UPDATE goals SET goal_type = CASE
        WHEN parent_goal_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM goals child WHERE child.parent_goal_id = goals.id AND child.deleted_at IS NULL) THEN 'supporting'
        WHEN priority = ${PRIMARY_PRIORITY} THEN 'primary'
        ELSE 'secondary' END;
      UPDATE goals SET parent_goal_id = NULL WHERE goal_type <> 'supporting';
    `)
    database.prepare("DELETE FROM sync_outbox WHERE table_name = 'goals' AND row_id NOT IN (SELECT value FROM json_each(?))").run(JSON.stringify(queued))
    convertSyncedCopies(database)
    database.exec('ALTER TABLE goals DROP COLUMN priority')
  },
}

/** The last synced copies have to take the new shape too, or every pending change would look like a conflict. */
function convertSyncedCopies(database: Database.Database): void {
  const copies = database.prepare(`
    SELECT c.row_id AS id, c.content, EXISTS (SELECT 1 FROM goals child WHERE child.parent_goal_id = c.row_id AND child.deleted_at IS NULL) AS has_supporting
    FROM goal_sync_copies c JOIN goals g ON g.id = c.row_id WHERE c.content <> 'deleted'
  `).all() as { id: string; content: string; has_supporting: number }[]
  const save = database.prepare('UPDATE goal_sync_copies SET content = ? WHERE row_id = ?')
  for (const copy of copies) {
    const [periodType, periodStart, title, target, unit, priority, deadline, parent, deletedAt] = JSON.parse(copy.content) as unknown[]
    const type = parent && !copy.has_supporting ? 'supporting' : priority === PRIMARY_PRIORITY ? 'primary' : 'secondary'
    save.run(JSON.stringify([periodType, periodStart, title, type, 'number', null, target, unit, deadline, type === 'supporting' ? parent : null, deletedAt]), copy.id)
  }
}
