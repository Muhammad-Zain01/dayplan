import type { DatabaseMigration } from './types'

export const taskTemplatesMigration: DatabaseMigration = {
  version: 4,
  apply(database) {
    database.exec(`
      CREATE TABLE task_templates (
        id TEXT PRIMARY KEY,
        workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 80),
        tasks_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX task_templates_workspace_updated
        ON task_templates(workspace_id, updated_at DESC);
    `)
  },
}
