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
]
