import { contextBridge, ipcRenderer } from 'electron'
import type { AppearanceMode, CompleteReviewInput, CurrentGoals, DailyActivity, DailyActivitySpan, DashboardMetrics, DueReview, FocusCalendarRange, FocusDashboardMetrics, FocusTimerPreferences, FocusTimerSnapshot, GoalConflict, GoalConflictChoice, GoalDraft, GoalProgressEntry, GoalWithProgress, McpHttpStatus, OwnerProfile, PeriodReview, ProgressEntryDraft, ReadSource, ReviewDraft, ReviewHistory, SupabaseConnectionStatus, SyncDifferenceReport, SyncStatus, TaskDraft, TaskPatch, TaskTemplate, TaskTemplateDraft, TaskTemplateRunResult, TodoistLabel, TodoistProject, TodoistTask, WorkspaceSetupStatus, WorkspaceSummary } from '../shared/domain'
import type { PeriodType } from '../shared/period'
import type { ReviewHistoryFilter } from '../shared/reviewSchemas'

const dayplanApi = {
  listTasks: (projectId?: string): Promise<TodoistTask[]> => ipcRenderer.invoke('tasks:list', projectId ? { project_id: projectId } : {}),
  getTask: (taskId: string): Promise<TodoistTask> => ipcRenderer.invoke('tasks:get', taskId),
  listProjects: (): Promise<TodoistProject[]> => ipcRenderer.invoke('tasks:projects'),
  listLabels: (): Promise<TodoistLabel[]> => ipcRenderer.invoke('tasks:labels'),
  listCompletedTasks: (since: string, until: string): Promise<TodoistTask[]> => ipcRenderer.invoke('tasks:completed', { since, until }),
  createTask: (draft: TaskDraft): Promise<TodoistTask> => ipcRenderer.invoke('tasks:create', draft),
  updateTask: (taskId: string, patch: TaskPatch): Promise<TodoistTask> => ipcRenderer.invoke('tasks:update', { task_id: taskId, ...patch }),
  reorderTask: (taskId: string, position: number): Promise<TodoistTask> => ipcRenderer.invoke('tasks:reorder', { task_id: taskId, position }),
  completeTask: (taskId: string): Promise<{ completed: true }> => ipcRenderer.invoke('tasks:complete', taskId),
  reopenTask: (taskId: string): Promise<{ reopened: true }> => ipcRenderer.invoke('tasks:reopen', taskId),
  deleteTask: (taskId: string): Promise<{ deleted: true; subtasks_also_deleted: true }> => ipcRenderer.invoke('tasks:delete', taskId),
  listTaskTemplates: (source: ReadSource = 'local'): Promise<TaskTemplate[]> => ipcRenderer.invoke('templates:list', { source }),
  createTaskTemplate: (draft: TaskTemplateDraft): Promise<TaskTemplate> => ipcRenderer.invoke('templates:create', draft),
  updateTaskTemplate: (templateId: string, draft: TaskTemplateDraft): Promise<TaskTemplate> => ipcRenderer.invoke('templates:update', { template_id: templateId, draft }),
  deleteTaskTemplate: (templateId: string): Promise<void> => ipcRenderer.invoke('templates:delete', templateId),
  runTaskTemplate: (templateId: string, dueDate: string): Promise<TaskTemplateRunResult> => ipcRenderer.invoke('templates:run', { template_id: templateId, due_date: dueDate }),
  getDashboardMetrics: (): Promise<DashboardMetrics> => ipcRenderer.invoke('dashboard:metrics'),
  getDailyActivity: (span: DailyActivitySpan): Promise<DailyActivity> => ipcRenderer.invoke('dashboard:daily-activity', { span }),
  getFocusTimerState: (): Promise<FocusTimerSnapshot> => ipcRenderer.invoke('focus-timer:get-state'),
  startFocusTimer: (minutes: number, activity?: string, taskId?: string): Promise<FocusTimerSnapshot> => ipcRenderer.invoke('focus-timer:start-focus', { minutes, activity, taskId }),
  recentActivities: (): Promise<string[]> => ipcRenderer.invoke('focus-timer:recent'),
  editActivity: (sessionId: string, activity: string, allMatching = false): Promise<FocusTimerSnapshot> => ipcRenderer.invoke('focus-timer:edit', { sessionId, activity, allMatching }),
  startBreakTimer: (minutes: number): Promise<FocusTimerSnapshot> => ipcRenderer.invoke('focus-timer:start-break', minutes),
  pauseFocusTimer: (): Promise<FocusTimerSnapshot> => ipcRenderer.invoke('focus-timer:pause'),
  resumeFocusTimer: (): Promise<FocusTimerSnapshot> => ipcRenderer.invoke('focus-timer:resume'),
  setFocusTimerRemaining: (minutes: number): Promise<FocusTimerSnapshot> => ipcRenderer.invoke('focus-timer:set-remaining', minutes),
  endFocusTimer: (): Promise<FocusTimerSnapshot> => ipcRenderer.invoke('focus-timer:end'),
  getFocusTimerPreferences: (): Promise<FocusTimerPreferences> => ipcRenderer.invoke('focus-timer:get-preferences'),
  setFocusTimerPreferences: (preferences: FocusTimerPreferences): Promise<FocusTimerPreferences> => ipcRenderer.invoke('focus-timer:set-preferences', preferences),
  getFocusDashboardMetrics: (days: 7 | 30 | 90, source: ReadSource = 'local'): Promise<FocusDashboardMetrics> => ipcRenderer.invoke('focus-dashboard:metrics', { days, source }),
  getFocusCalendar: (from: string, to: string, source: ReadSource = 'local'): Promise<FocusCalendarRange> => ipcRenderer.invoke('calendar:range', { from, to, source }),
  getActivityRange: (from: string, to: string, source: ReadSource = 'local'): Promise<FocusCalendarRange> => ipcRenderer.invoke('calendar:activities', { from, to, source }),
  listCurrentGoals: (source: ReadSource = 'local'): Promise<CurrentGoals> => ipcRenderer.invoke('goals:list-current', { source }),
  listPeriodGoals: (periodType: PeriodType, periodStart: string, source: ReadSource = 'local'): Promise<GoalWithProgress[]> => ipcRenderer.invoke('goals:list-period', { periodType, periodStart, source }),
  listGoalDeadlines: (from: string, to: string, source: ReadSource = 'local'): Promise<GoalWithProgress[]> => ipcRenderer.invoke('goals:list-deadlines', { from, to, source }),
  listGoalProgress: (goalId: string, source: ReadSource = 'local'): Promise<GoalProgressEntry[]> => ipcRenderer.invoke('goals:list-progress', { goalId, source }),
  createGoal: (draft: GoalDraft): Promise<GoalWithProgress> => ipcRenderer.invoke('goals:create', draft),
  updateGoal: (goalId: string, draft: GoalDraft): Promise<GoalWithProgress> => ipcRenderer.invoke('goals:update', { goalId, draft }),
  deleteGoal: (goalId: string): Promise<void> => ipcRenderer.invoke('goals:delete', { goalId }),
  addGoalProgress: (goalId: string, entry: ProgressEntryDraft): Promise<GoalWithProgress> => ipcRenderer.invoke('goals:add-progress', { goalId, entry }),
  setGoalChecklistItem: (goalId: string, itemId: string, done: boolean): Promise<GoalWithProgress> => ipcRenderer.invoke('goals:check-item', { goalId, itemId, done }),
  removeGoalProgress: (goalId: string, entryId: string): Promise<GoalWithProgress> => ipcRenderer.invoke('goals:remove-progress', { goalId, entryId }),
  listDueReviews: (): Promise<DueReview[]> => ipcRenderer.invoke('reviews:list-due'),
  getReviewDraft: (periodType: PeriodType, periodStart: string): Promise<ReviewDraft> => ipcRenderer.invoke('reviews:get-draft', { periodType, periodStart }),
  completeReview: (input: CompleteReviewInput): Promise<PeriodReview> => ipcRenderer.invoke('reviews:complete', input),
  getReviewHistory: (filter: ReviewHistoryFilter, source: ReadSource = 'local'): Promise<ReviewHistory> => ipcRenderer.invoke('reviews:history', { ...filter, source }),
  onReviewsDueChanged: (listener: (reviews: DueReview[]) => void): (() => void) => {
    const handleDue = (_event: Electron.IpcRendererEvent, reviews: DueReview[]): void => listener(reviews)
    ipcRenderer.on('reviews:due-changed', handleDue)
    return () => ipcRenderer.removeListener('reviews:due-changed', handleDue)
  },
  getSupabaseConnectionStatus: (): Promise<SupabaseConnectionStatus> => ipcRenderer.invoke('sync:get-connection-status'),
  saveSupabaseConnection: (connectionString: string): Promise<SupabaseConnectionStatus> => ipcRenderer.invoke('sync:save-connection', { connection_string: connectionString }),
  testSupabaseConnection: (): Promise<SupabaseConnectionStatus> => ipcRenderer.invoke('sync:test-connection'),
  disconnectSupabase: (): Promise<SupabaseConnectionStatus> => ipcRenderer.invoke('sync:disconnect'),
  syncNow: (): Promise<SyncStatus> => ipcRenderer.invoke('sync:run-now'),
  getSyncStatus: (): Promise<SyncStatus> => ipcRenderer.invoke('sync:get-status'),
  confirmProjectUpload: (): Promise<SyncStatus> => ipcRenderer.invoke('sync:confirm-project-upload'),
  checkSyncDifferences: (): Promise<SyncDifferenceReport> => ipcRenderer.invoke('sync:check-differences'),
  repairSyncDifferences: (): Promise<SyncDifferenceReport> => ipcRenderer.invoke('sync:repair-differences'),
  listGoalConflicts: (): Promise<GoalConflict[]> => ipcRenderer.invoke('sync:list-goal-conflicts'),
  resolveGoalConflict: (goalId: string, choice: GoalConflictChoice): Promise<SyncStatus> => ipcRenderer.invoke('sync:resolve-goal-conflict', { goalId, choice }),
  onSyncStatus: (listener: (status: SyncStatus) => void): (() => void) => {
    const handleStatus = (_event: Electron.IpcRendererEvent, status: SyncStatus): void => listener(status)
    ipcRenderer.on('sync:status', handleStatus)
    return () => ipcRenderer.removeListener('sync:status', handleStatus)
  },
  onDataChanged: (listener: () => void): (() => void) => {
    const handleChange = (): void => listener()
    ipcRenderer.on('data:changed', handleChange)
    return () => ipcRenderer.removeListener('data:changed', handleChange)
  },
  onTrayFocus: (listener: (minutes: number) => void): (() => void) => {
    const handleRequest = (_event: Electron.IpcRendererEvent, minutes: number): void => listener(minutes)
    ipcRenderer.on('focus-timer:request', handleRequest)
    return () => ipcRenderer.removeListener('focus-timer:request', handleRequest)
  },
  onFocusTimerState: (listener: (snapshot: FocusTimerSnapshot) => void): (() => void) => {
    const handleState = (_event: Electron.IpcRendererEvent, snapshot: FocusTimerSnapshot): void => listener(snapshot)
    ipcRenderer.on('focus-timer:state', handleState)
    return () => ipcRenderer.removeListener('focus-timer:state', handleState)
  },
  getAppearance: (): Promise<AppearanceMode> => ipcRenderer.invoke('settings:get-appearance'),
  setAppearance: (mode: AppearanceMode): Promise<void> => ipcRenderer.invoke('settings:set-appearance', mode),
  getTodoistStatus: (): Promise<{ configured: boolean }> => ipcRenderer.invoke('settings:todoist-status'),
  testNotification: (): Promise<{ shown: true }> => ipcRenderer.invoke('settings:test-notification'),
  saveTodoistToken: (token: string): Promise<void> => ipcRenderer.invoke('settings:save-todoist-token', { token }),
  removeTodoistToken: (): Promise<void> => ipcRenderer.invoke('settings:remove-todoist-token'),
  testTodoistConnection: (candidateToken?: string): Promise<{ connected: true }> => ipcRenderer.invoke('settings:test-todoist', candidateToken === undefined ? undefined : { token: candidateToken }),
  getMcpHttpStatus: (): Promise<McpHttpStatus> => ipcRenderer.invoke('settings:mcp-http-status'),
  setMcpHttpEnabled: (enabled: boolean): Promise<McpHttpStatus> => ipcRenderer.invoke('settings:set-mcp-http-enabled', enabled),
  listWorkspaces: (includeArchived = false): Promise<WorkspaceSummary[]> => ipcRenderer.invoke('workspace:list', { include_archived: includeArchived }),
  getWorkspaceSetupStatus: (): Promise<WorkspaceSetupStatus> => ipcRenderer.invoke('workspace:setup-status'),
  getOwnerProfile: (): Promise<OwnerProfile> => ipcRenderer.invoke('workspace:get-owner-profile'),
  setOwnerName: (name: string): Promise<OwnerProfile> => ipcRenderer.invoke('workspace:set-owner-name', name),
  saveInitialIdentity: (ownerName: string, workspaceName: string): Promise<void> => ipcRenderer.invoke('workspace:save-initial-identity', { owner_name: ownerName, workspace_name: workspaceName }),
  completeInitialSetup: (): Promise<void> => ipcRenderer.invoke('workspace:complete-initial-setup'),
  completeWorkspaceSetup: (workspaceId: string): Promise<void> => ipcRenderer.invoke('workspace:complete-setup', workspaceId),
  createWorkspace: (name: string): Promise<WorkspaceSummary> => ipcRenderer.invoke('workspace:create', name),
  renameWorkspace: (workspaceId: string, name: string): Promise<WorkspaceSummary> => ipcRenderer.invoke('workspace:rename', { workspace_id: workspaceId, name }),
  archiveWorkspace: (workspaceId: string): Promise<{ archived: true; activeWorkspaceId: string }> => ipcRenderer.invoke('workspace:archive', workspaceId),
  restoreWorkspace: (workspaceId: string): Promise<WorkspaceSummary> => ipcRenderer.invoke('workspace:restore', workspaceId),
  selectWorkspace: (workspaceId: string): Promise<WorkspaceSummary> => ipcRenderer.invoke('workspace:select', workspaceId),
}

contextBridge.exposeInMainWorld('dayplan', dayplanApi)
