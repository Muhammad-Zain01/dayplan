import {
  AddProgressRequestSchema, CheckItemRequestSchema, CurrentGoalsRequestSchema, DeleteGoalRequestSchema, GoalDeadlinesRequestSchema, GoalDraftSchema,
  GoalProgressRequestSchema, PeriodGoalsRequestSchema, RemoveProgressRequestSchema, UpdateGoalRequestSchema,
} from '../../shared/goalSchemas'
import type { GoalService } from '../goals/GoalService'
import type { WorkspaceApplicationService } from '../workspaces/WorkspaceApplicationService'
import { parseInput, type IpcRouter } from './IpcRouter'

export class GoalIpcController {
  constructor(
    private readonly goalService: GoalService,
    private readonly workspaceService: WorkspaceApplicationService,
  ) {}

  register(router: IpcRouter): void {
    const workspaceId = (): string => this.workspaceService.getActiveWorkspaceId()
    router.handle('goals:list-current', (_event, input) => {
      return this.goalService.listCurrent(workspaceId(), parseInput(CurrentGoalsRequestSchema, input ?? {}).source)
    })
    router.handle('goals:list-period', (_event, input) => {
      const { source, ...period } = parseInput(PeriodGoalsRequestSchema, input)
      return this.goalService.list(workspaceId(), period, source)
    })
    router.handle('goals:list-deadlines', (_event, input) => {
      const { source, ...range } = parseInput(GoalDeadlinesRequestSchema, input)
      return this.goalService.listDeadlines(workspaceId(), range, source)
    })
    router.handle('goals:list-progress', (_event, input) => {
      const { goalId, source } = parseInput(GoalProgressRequestSchema, input)
      return this.goalService.listProgress(workspaceId(), goalId, source)
    })
    router.handle('goals:create', (_event, input) => this.goalService.create(workspaceId(), parseInput(GoalDraftSchema, input)))
    router.handle('goals:update', (_event, input) => {
      const { goalId, draft } = parseInput(UpdateGoalRequestSchema, input)
      return this.goalService.update(workspaceId(), goalId, draft)
    })
    router.handle('goals:delete', (_event, input) => this.goalService.delete(workspaceId(), parseInput(DeleteGoalRequestSchema, input).goalId))
    router.handle('goals:add-progress', (_event, input) => {
      const { goalId, entry } = parseInput(AddProgressRequestSchema, input)
      return this.goalService.addProgress(workspaceId(), goalId, entry)
    })
    router.handle('goals:check-item', (_event, input) => {
      const { goalId, itemId, done } = parseInput(CheckItemRequestSchema, input)
      return this.goalService.setChecklistItem(workspaceId(), goalId, itemId, done)
    })
    router.handle('goals:remove-progress', (_event, input) => {
      const { goalId, entryId } = parseInput(RemoveProgressRequestSchema, input)
      return this.goalService.removeProgress(workspaceId(), goalId, entryId)
    })
  }
}
