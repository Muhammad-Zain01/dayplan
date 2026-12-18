import { describe, expect, it, vi } from 'vitest'
import { buildFocusCalendar } from '../../shared/focusAggregation'
import { registerTools } from '../testing/toolHarness'
import { WORKSPACE_ID } from '../testing/testDatabase'
import { FocusCalendarMcpTools } from './FocusCalendarMcpTools'

describe('FocusCalendarMcpTools', () => {
  it('is read-only, includes both dates, and returns the documented shape', async () => {
    const from = new Date(2026, 11, 14)
    const to = new Date(2026, 11, 21)
    const service = { getCalendarRange: vi.fn(async () => buildFocusCalendar([], from, to, new Date(2026, 11, 18))) }
    const tool = registerTools(new FocusCalendarMcpTools(service as never)).get('focus_calendar_list')!

    expect(tool.config.annotations).toMatchObject({ readOnlyHint: true, destructiveHint: false })
    const result = await tool.handler({ workspace_id: WORKSPACE_ID, from_date: '2026-12-14', to_date: '2026-12-20' })
    expect(service.getCalendarRange).toHaveBeenCalledWith(WORKSPACE_ID, { from: from.toISOString(), to: to.toISOString() })
    expect(tool.config.outputSchema.safeParse(result.structuredContent).success).toBe(true)
  })

  it('requires a workspace and real dates', () => {
    const { inputSchema } = registerTools(new FocusCalendarMcpTools({} as never)).get('focus_calendar_list')!.config
    const valid = { workspace_id: WORKSPACE_ID, from_date: '2026-12-14', to_date: '2026-12-20' }
    expect(inputSchema.safeParse(valid).success).toBe(true)
    expect(inputSchema.safeParse({ ...valid, workspace_id: undefined }).success).toBe(false)
    expect(inputSchema.safeParse({ ...valid, from_date: '2026-02-30' }).success).toBe(false)
    expect(inputSchema.safeParse({ ...valid, source: 'supabase' }).success).toBe(false)
  })
})
