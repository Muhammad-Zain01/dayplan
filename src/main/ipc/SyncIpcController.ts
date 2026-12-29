import { ResolveGoalConflictRequestSchema, SaveConnectionRequestSchema } from '../../shared/syncSchemas'
import type { SyncApplicationService } from '../sync/SyncApplicationService'
import { parseInput, type IpcRouter } from './IpcRouter'

/** The connection string arrives once, in `sync:save-connection`. No response or event contains it. */
export class SyncIpcController {
  constructor(private readonly syncService: SyncApplicationService) {}

  register(router: IpcRouter): void {
    router.handle('sync:get-connection-status', () => this.syncService.getConnectionStatus())
    router.handle('sync:save-connection', (_event, input) => this.syncService.saveConnection(parseInput(SaveConnectionRequestSchema, input).connection_string))
    router.handle('sync:test-connection', () => this.syncService.testConnection())
    router.handle('sync:disconnect', () => this.syncService.disconnect())
    router.handle('sync:run-now', () => this.syncService.runNow())
    router.handle('sync:get-status', () => this.syncService.getStatus())
    router.handle('sync:confirm-project-upload', () => this.syncService.confirmProjectUpload())
    router.handle('sync:check-differences', () => this.syncService.checkDifferences())
    router.handle('sync:repair-differences', () => this.syncService.repairDifferences())
    router.handle('sync:list-goal-conflicts', () => this.syncService.listGoalConflicts())
    router.handle('sync:resolve-goal-conflict', (_event, input) => {
      const { goalId, choice } = parseInput(ResolveGoalConflictRequestSchema, input)
      return this.syncService.resolveGoalConflict(goalId, choice)
    })
  }
}
