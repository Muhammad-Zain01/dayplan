import { CalendarRangeRequestSchema } from '../../shared/calendarSchemas'
import { DailyActivityRequestSchema } from '../../shared/dashboardSchemas'
import type { FocusCalendarService } from '../calendar/FocusCalendarService'
import type { DailyActivityService } from '../dashboard/DailyActivityService'
import type { WorkspaceApplicationService } from '../workspaces/WorkspaceApplicationService'
import { parseInput, type IpcRouter } from './IpcRouter'

export class CalendarIpcController {
  constructor(
    private readonly calendarService: FocusCalendarService,
    private readonly dailyActivityService: DailyActivityService,
    private readonly workspaceService: WorkspaceApplicationService,
  ) {}

  register(router: IpcRouter): void {
    router.handle('calendar:activities', (_event, input) => {
      const { source, ...range } = parseInput(CalendarRangeRequestSchema, input)
      return this.calendarService.getActivityRange(this.workspaceService.getActiveWorkspaceId(), range, source)
    })
    router.handle('dashboard:daily-activity', (_event, input) => {
      return this.dailyActivityService.getDailyActivity(this.workspaceService.getActiveWorkspaceId(), parseInput(DailyActivityRequestSchema, input).span)
    })
    router.handle('calendar:range', (_event, input) => {
      const { source, ...range } = parseInput(CalendarRangeRequestSchema, input)
      return this.calendarService.getCalendarRange(this.workspaceService.getActiveWorkspaceId(), range, source)
    })
  }
}
