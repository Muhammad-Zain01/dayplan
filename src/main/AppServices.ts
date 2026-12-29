import type { DatabaseService } from './database/DatabaseService'
import { DashboardService } from './dashboard/DashboardService'
import { DailyActivityService } from './dashboard/DailyActivityService'
import { FocusCalendarService } from './calendar/FocusCalendarService'
import { FocusDashboardService } from './focus/FocusDashboardService'
import { FocusSessionRepository } from './focus/FocusSessionRepository'
import { GoalProgressRepository } from './goals/GoalProgressRepository'
import { GoalRepository } from './goals/GoalRepository'
import { GoalService } from './goals/GoalService'
import { LocalGoalReader } from './goals/LocalGoalReader'
import { TodoistApiClient } from './integrations/todoist/TodoistApiClient'
import { FocusCalendarMcpTools } from './mcp/FocusCalendarMcpTools'
import { GoalMcpTools } from './mcp/GoalMcpTools'
import { TodoistDeleteApprovalService } from './mcp/TodoistDeleteApprovalService'
import { ReviewMcpTools } from './mcp/ReviewMcpTools'
import { PeriodReviewRepository } from './reviews/PeriodReviewRepository'
import { ReviewService } from './reviews/ReviewService'
import { TodoistTaskMcpTools } from './mcp/TodoistTaskMcpTools'
import { CredentialService } from './security/CredentialService'
import { SettingsApplicationService } from './settings/SettingsApplicationService'
import { SettingsRepository } from './settings/SettingsRepository'
import { ReadSourceSelector } from './sources/ReadSourceSelector'
import { LocalChangeNotifier } from './sync/LocalChangeNotifier'
import { PgSqlClient, supabasePoolConfig } from './sync/remote/PgSqlClient'
import { createRemoteReaders } from './sync/remote/RemoteReadRepositories'
import { RemoteSchemaMigrator } from './sync/remote/RemoteSchemaMigrator'
import { SupabaseConnectionService } from './sync/SupabaseConnectionService'
import { SyncApplicationService } from './sync/SyncApplicationService'
import { SyncDifferenceService } from './sync/SyncDifferenceService'
import { SyncOutboxRepository } from './sync/SyncOutboxRepository'
import { SyncScheduler } from './sync/SyncScheduler'
import { GoalSyncRepository } from './sync/goals/GoalSyncRepository'
import { GoalSyncService } from './sync/goals/GoalSyncService'
import { SyncService } from './sync/SyncService'
import { SyncStateRepository } from './sync/SyncStateRepository'
import { loadTrustedCertificates } from './sync/trustedCertificates'
import { TaskApplicationService } from './tasks/TaskApplicationService'
import { WorkspaceRepository } from './workspaces/WorkspaceRepository'
import { WorkspaceSettingsRepository } from './workspaces/WorkspaceSettingsRepository'
import { WorkspaceApplicationService } from './workspaces/WorkspaceApplicationService'
import { WorkspaceMcpTools } from './mcp/WorkspaceMcpTools'
import { TaskTemplateRepository } from './templates/TaskTemplateRepository'
import { TaskTemplateService } from './templates/TaskTemplateService'

export interface AppEnvironment {
  platform: string
  appVersion: string
  supabaseRootCertificatePath: string
  isOnline: () => boolean
}

export class AppServices {
  readonly localChanges = new LocalChangeNotifier()
  readonly credentialService: CredentialService
  readonly todoistApiClient: TodoistApiClient
  readonly taskService: TaskApplicationService
  readonly dashboardService: DashboardService
  readonly dailyActivityService: DailyActivityService
  readonly focusSessionRepository: FocusSessionRepository
  readonly focusDashboardService: FocusDashboardService
  readonly focusCalendarService: FocusCalendarService
  readonly focusCalendarMcpTools: FocusCalendarMcpTools
  readonly goalService: GoalService
  readonly goalMcpTools: GoalMcpTools
  readonly reviewService: ReviewService
  readonly reviewMcpTools: ReviewMcpTools
  readonly settingsService: SettingsApplicationService
  readonly deleteApprovalService: TodoistDeleteApprovalService
  readonly mcpTools: TodoistTaskMcpTools
  readonly workspaceService: WorkspaceApplicationService
  readonly workspaceMcpTools: WorkspaceMcpTools
  readonly taskTemplateService: TaskTemplateService

  readonly supabaseConnection: SupabaseConnectionService
  readonly syncService: SyncService
  readonly syncScheduler: SyncScheduler
  readonly syncApplicationService: SyncApplicationService

  constructor(databaseService: DatabaseService, environment: AppEnvironment) {
    const settingsRepository = new SettingsRepository(databaseService)
    const workspaceRepository = new WorkspaceRepository(databaseService.database)
    const workspaceSettingsRepository = new WorkspaceSettingsRepository(databaseService.database)
    this.credentialService = new CredentialService(workspaceSettingsRepository)
    this.workspaceService = new WorkspaceApplicationService(workspaceRepository, this.credentialService, this.localChanges.notify)
    this.todoistApiClient = new TodoistApiClient(this.credentialService)
    this.taskService = new TaskApplicationService(this.todoistApiClient)
    this.dashboardService = new DashboardService(this.taskService)
    this.focusSessionRepository = new FocusSessionRepository(databaseService.database)
    const taskTemplateRepository = new TaskTemplateRepository(databaseService.database)
    const goalRepository = new GoalRepository(databaseService.database)
    const goalProgressRepository = new GoalProgressRepository(databaseService.database)
    const reviewRepository = new PeriodReviewRepository(databaseService.database)
    const syncState = new SyncStateRepository(databaseService.database)
    const syncOutbox = new SyncOutboxRepository(databaseService.database)
    const remoteSchema = new RemoteSchemaMigrator()
    this.supabaseConnection = new SupabaseConnectionService(settingsRepository, syncState, remoteSchema, (connection) => {
      return new PgSqlClient(supabasePoolConfig(connection, loadTrustedCertificates(environment.supabaseRootCertificatePath), `dayplan/${environment.appVersion}`))
    })
    const goalSyncRows = new GoalSyncRepository(databaseService.database)
    const goalSync = new GoalSyncService(goalSyncRows, goalRepository, goalProgressRepository, syncOutbox, this.localChanges.notify)
    this.syncService = new SyncService(databaseService.database, this.supabaseConnection, remoteSchema, syncOutbox, syncState, goalSync, {
      device: { platform: environment.platform, appVersion: environment.appVersion }, isOnline: environment.isOnline,
    })
    this.syncScheduler = new SyncScheduler(this.syncService, environment.isOnline)
    this.syncApplicationService = new SyncApplicationService(
      this.supabaseConnection, this.syncService, this.syncScheduler,
      new SyncDifferenceService(databaseService.database, this.supabaseConnection, remoteSchema, syncOutbox, syncState, goalSyncRows), goalSync,
    )
    const readSources = new ReadSourceSelector({
      focus: this.focusSessionRepository,
      goals: new LocalGoalReader(goalRepository, goalProgressRepository),
      reviews: reviewRepository,
      templates: taskTemplateRepository,
    }, createRemoteReaders(() => this.supabaseConnection.getClient(), (count) => this.syncService.reportUnreadableRecords(count)))
    this.taskTemplateService = new TaskTemplateService(taskTemplateRepository, readSources, this.taskService, this.workspaceService, this.localChanges.notify)
    this.focusDashboardService = new FocusDashboardService(readSources)
    this.focusCalendarService = new FocusCalendarService(readSources, this.workspaceService)
    this.dailyActivityService = new DailyActivityService(this.taskService, this.focusCalendarService)
    this.focusCalendarMcpTools = new FocusCalendarMcpTools(this.focusCalendarService)
    this.goalService = new GoalService(databaseService.database, goalRepository, goalProgressRepository, readSources, this.workspaceService, this.localChanges.notify)
    this.goalMcpTools = new GoalMcpTools(this.goalService)
    this.reviewService = new ReviewService(databaseService.database, reviewRepository, goalRepository, goalProgressRepository, readSources, this.workspaceService, this.localChanges.notify)
    this.reviewMcpTools = new ReviewMcpTools(this.reviewService)
    this.settingsService = new SettingsApplicationService(this.credentialService, this.todoistApiClient, settingsRepository, workspaceSettingsRepository)
    this.deleteApprovalService = new TodoistDeleteApprovalService()
    this.mcpTools = new TodoistTaskMcpTools(this.taskService, this.deleteApprovalService, this.workspaceService)
    this.workspaceMcpTools = new WorkspaceMcpTools(this.workspaceService)
  }
}
