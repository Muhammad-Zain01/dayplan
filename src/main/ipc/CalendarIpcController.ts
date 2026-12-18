import { CalendarRangeRequestSchema } from '../../shared/calendarSchemas'
import type { FocusCalendarService } from '../calendar/FocusCalendarService'
import type { WorkspaceApplicationService } from '../workspaces/WorkspaceApplicationService'
import { parseInput, type IpcRouter } from './IpcRouter'

export class CalendarIpcController {
  constructor(
    private readonly calendarService: FocusCalendarService,
    private readonly workspaceService: WorkspaceApplicationService,
  ) {}

  register(router: IpcRouter): void {
    router.handle('calendar:range', (_event, input) => {
      const { source, ...range } = parseInput(CalendarRangeRequestSchema, input)
      return this.calendarService.getCalendarRange(this.workspaceService.getActiveWorkspaceId(), range, source)
    })
  }
}
