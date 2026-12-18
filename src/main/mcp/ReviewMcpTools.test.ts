import { describe, expect, it, vi } from 'vitest'
import { WORKSPACE_ID } from '../testing/testDatabase'
import { registerTools } from '../testing/toolHarness'
import { ReviewMcpTools } from './ReviewMcpTools'

describe('ReviewMcpTools', () => {
  it('offers only a read-only list of due reviews', async () => {
    const reviews = [{ periodType: 'week', periodStart: '2026-12-07', periodEnd: '2026-12-14', goalsTotal: 2, goalsCompleted: 1 }]
    const getDueReviews = vi.fn(() => reviews)
    const tools = registerTools(new ReviewMcpTools({ getDueReviews } as never))
    expect([...tools.keys()]).toEqual(['reviews_list_due'])
    const tool = tools.get('reviews_list_due')!
    expect(tool.config.annotations.readOnlyHint).toBe(true)
    const { structuredContent } = await tool.handler({ workspace_id: WORKSPACE_ID })
    expect(tool.config.outputSchema.parse(structuredContent)).toEqual({ reviews })
    expect(getDueReviews).toHaveBeenCalledWith(WORKSPACE_ID)
  })
})
