import { CompleteReviewInputSchema, ReviewHistoryRequestSchema, ReviewPeriodSchema } from '../../shared/reviewSchemas'
import type { ReviewService } from '../reviews/ReviewService'
import type { WorkspaceApplicationService } from '../workspaces/WorkspaceApplicationService'
import { parseInput, type IpcRouter } from './IpcRouter'

export class ReviewIpcController {
  constructor(
    private readonly reviewService: ReviewService,
    private readonly workspaceService: WorkspaceApplicationService,
  ) {}

  register(router: IpcRouter): void {
    const workspaceId = (): string => this.workspaceService.getActiveWorkspaceId()
    router.handle('reviews:list-due', () => this.reviewService.getDueReviews(workspaceId()))
    router.handle('reviews:get-draft', (_event, input) => {
      const { periodType, periodStart } = parseInput(ReviewPeriodSchema, input)
      return this.reviewService.getReviewDraft(workspaceId(), periodType, periodStart)
    })
    router.handle('reviews:complete', (_event, input) => this.reviewService.completeReview(workspaceId(), parseInput(CompleteReviewInputSchema, input)))
    router.handle('reviews:history', (_event, input) => {
      const { source, ...filter } = parseInput(ReviewHistoryRequestSchema, input)
      return this.reviewService.listHistory(workspaceId(), filter, source)
    })
  }
}
