import type { McpServer } from '@modelcontextprotocol/server'
import * as z from 'zod/v4'
import { PeriodTypeSchema } from '../../shared/goalSchemas'
import type { ReviewService } from '../reviews/ReviewService'
import { READ_ONLY_ANNOTATIONS, toolResult } from './toolResult'

const DueReviewSchema = z.object({
  periodType: PeriodTypeSchema,
  periodStart: z.iso.date(),
  periodEnd: z.iso.date(),
  goalsTotal: z.number().int().nonnegative(),
  goalsCompleted: z.number().int().nonnegative(),
})

export class ReviewMcpTools {
  constructor(private readonly reviewService: ReviewService) {}

  register(server: McpServer): void {
    server.registerTool('reviews_list_due', {
      description: 'List ended weeks, months, and years in the specified workspace that have goals and still need a review. The period end is the first day after the period. Reviews are completed by the person in Dayplan, not through MCP.',
      inputSchema: z.object({ workspace_id: z.string().uuid() }).strict(),
      outputSchema: z.object({ reviews: z.array(DueReviewSchema) }),
      annotations: READ_ONLY_ANNOTATIONS,
    }, async ({ workspace_id }) => toolResult({ reviews: this.reviewService.getDueReviews(workspace_id) }))
  }
}
