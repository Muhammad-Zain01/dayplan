import { taskTemplatePriorityMigration } from '../../templates/TaskTemplatePriorityMigration'
import type { DatabaseMigration } from './types'
import { settingsMigration } from './v1Settings'
import { focusHistoryMigration } from './v2FocusHistory'
import { workspacesMigration } from './v3Workspaces'
import { taskTemplatesMigration } from './v4TaskTemplates'
import { syncColumnsMigration } from './v6SyncColumns'
import { goalsMigration } from './v7Goals'
import { reviewsMigration } from './v8Reviews'
import { syncOutboxMigration } from './v9SyncOutbox'
import { goalSyncMigration } from './v11GoalSync'
import { goalTypesMigration } from './v12GoalTypes'
import { goalChecklistsMigration } from './v13GoalChecklists'

export const DATABASE_MIGRATIONS: readonly DatabaseMigration[] = [
  settingsMigration,
  focusHistoryMigration,
  workspacesMigration,
  taskTemplatesMigration,
  taskTemplatePriorityMigration,
  syncColumnsMigration,
  goalsMigration,
  reviewsMigration,
  syncOutboxMigration,
  {
    version: 10,
    apply(database) {
      database.exec('ALTER TABLE focus_sessions ADD COLUMN activity TEXT; ALTER TABLE focus_sessions ADD COLUMN task_id TEXT;')
    },
  },
  goalSyncMigration,
  goalTypesMigration,
  goalChecklistsMigration,
]
