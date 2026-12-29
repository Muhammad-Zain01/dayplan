import type { AppearanceMode, CompleteReviewInput, CurrentGoals, DailyActivity, DailyActivitySpan, DashboardMetrics, DueReview, FocusCalendarRange, FocusDashboardMetrics, FocusTimerPreferences, FocusTimerSnapshot, GoalConflict, GoalConflictChoice, GoalDraft, GoalProgressEntry, GoalWithProgress, McpHttpStatus, OwnerProfile, PeriodReview, ProgressEntryDraft, ReadSource, ReviewDraft, ReviewHistory, SupabaseConnectionStatus, SyncDifferenceReport, SyncStatus, TaskDraft, TaskPatch, TaskTemplate, TaskTemplateDraft, TaskTemplateRunResult, TodoistLabel, TodoistProject, TodoistTask, WorkspaceSetupStatus, WorkspaceSummary } from '../shared/domain'
import type { PeriodType } from '../shared/period'
import type { ReviewHistoryFilter } from '../shared/reviewSchemas'

declare global {
  interface Window {
    dayplan: {
      listTasks(projectId?: string): Promise<TodoistTask[]>
      getTask(taskId: string): Promise<TodoistTask>
      listProjects(): Promise<TodoistProject[]>
      listLabels(): Promise<TodoistLabel[]>
      listCompletedTasks(since: string, until: string): Promise<TodoistTask[]>
      createTask(draft: TaskDraft): Promise<TodoistTask>
      updateTask(taskId: string, patch: TaskPatch): Promise<TodoistTask>
      reorderTask(taskId: string, position: number): Promise<TodoistTask>
      completeTask(taskId: string): Promise<{ completed: true }>
      reopenTask(taskId: string): Promise<{ reopened: true }>
      deleteTask(taskId: string): Promise<{ deleted: true; subtasks_also_deleted: true }>
      listTaskTemplates(source?: ReadSource): Promise<TaskTemplate[]>
      createTaskTemplate(draft: TaskTemplateDraft): Promise<TaskTemplate>
      updateTaskTemplate(templateId: string, draft: TaskTemplateDraft): Promise<TaskTemplate>
      deleteTaskTemplate(templateId: string): Promise<void>
      runTaskTemplate(templateId: string, dueDate: string): Promise<TaskTemplateRunResult>
      getDashboardMetrics(): Promise<DashboardMetrics>
      getDailyActivity(span: DailyActivitySpan): Promise<DailyActivity>
      getFocusTimerState(): Promise<FocusTimerSnapshot>
      recentActivities(): Promise<string[]>
      editActivity(sessionId: string, activity: string, allMatching?: boolean): Promise<FocusTimerSnapshot>
      startFocusTimer(minutes: number, activity?: string, taskId?: string): Promise<FocusTimerSnapshot>
      startBreakTimer(minutes: number): Promise<FocusTimerSnapshot>
      pauseFocusTimer(): Promise<FocusTimerSnapshot>
      resumeFocusTimer(): Promise<FocusTimerSnapshot>
      setFocusTimerRemaining(minutes: number): Promise<FocusTimerSnapshot>
      endFocusTimer(): Promise<FocusTimerSnapshot>
      getFocusTimerPreferences(): Promise<FocusTimerPreferences>
      setFocusTimerPreferences(preferences: FocusTimerPreferences): Promise<FocusTimerPreferences>
      getFocusDashboardMetrics(days: 7 | 30 | 90, source?: ReadSource): Promise<FocusDashboardMetrics>
      getFocusCalendar(from: string, to: string, source?: ReadSource): Promise<FocusCalendarRange>
      getActivityRange(from: string, to: string, source?: ReadSource): Promise<FocusCalendarRange>
      listCurrentGoals(source?: ReadSource): Promise<CurrentGoals>
      listPeriodGoals(periodType: PeriodType, periodStart: string, source?: ReadSource): Promise<GoalWithProgress[]>
      listGoalDeadlines(from: string, to: string, source?: ReadSource): Promise<GoalWithProgress[]>
      listGoalProgress(goalId: string, source?: ReadSource): Promise<GoalProgressEntry[]>
      createGoal(draft: GoalDraft): Promise<GoalWithProgress>
      updateGoal(goalId: string, draft: GoalDraft): Promise<GoalWithProgress>
      deleteGoal(goalId: string): Promise<void>
      addGoalProgress(goalId: string, entry: ProgressEntryDraft): Promise<GoalWithProgress>
      setGoalChecklistItem(goalId: string, itemId: string, done: boolean): Promise<GoalWithProgress>
      removeGoalProgress(goalId: string, entryId: string): Promise<GoalWithProgress>
      listDueReviews(): Promise<DueReview[]>
      getReviewDraft(periodType: PeriodType, periodStart: string): Promise<ReviewDraft>
      completeReview(input: CompleteReviewInput): Promise<PeriodReview>
      getReviewHistory(filter: ReviewHistoryFilter, source?: ReadSource): Promise<ReviewHistory>
      onReviewsDueChanged(listener: (reviews: DueReview[]) => void): () => void
      getSupabaseConnectionStatus(): Promise<SupabaseConnectionStatus>
      saveSupabaseConnection(connectionString: string): Promise<SupabaseConnectionStatus>
      testSupabaseConnection(): Promise<SupabaseConnectionStatus>
      disconnectSupabase(): Promise<SupabaseConnectionStatus>
      syncNow(): Promise<SyncStatus>
      getSyncStatus(): Promise<SyncStatus>
      confirmProjectUpload(): Promise<SyncStatus>
      checkSyncDifferences(): Promise<SyncDifferenceReport>
      repairSyncDifferences(): Promise<SyncDifferenceReport>
      listGoalConflicts(): Promise<GoalConflict[]>
      resolveGoalConflict(goalId: string, choice: GoalConflictChoice): Promise<SyncStatus>
      onSyncStatus(listener: (status: SyncStatus) => void): () => void
      onDataChanged(listener: () => void): () => void
      onTrayFocus(listener: (minutes:number)=>void):()=>void
      onFocusTimerState(listener: (snapshot: FocusTimerSnapshot) => void): () => void
      getAppearance(): Promise<AppearanceMode>
      setAppearance(mode: AppearanceMode): Promise<void>
      getTodoistStatus(): Promise<{ configured: boolean }>
      testNotification(): Promise<{ shown: true }>
      saveTodoistToken(token: string): Promise<void>
      removeTodoistToken(): Promise<void>
      testTodoistConnection(candidateToken?: string): Promise<{ connected: true }>
      getMcpHttpStatus(): Promise<McpHttpStatus>
      setMcpHttpEnabled(enabled: boolean): Promise<McpHttpStatus>
      listWorkspaces(includeArchived?: boolean): Promise<WorkspaceSummary[]>
      getWorkspaceSetupStatus(): Promise<WorkspaceSetupStatus>
      getOwnerProfile(): Promise<OwnerProfile>
      setOwnerName(name: string): Promise<OwnerProfile>
      saveInitialIdentity(ownerName: string, workspaceName: string): Promise<void>
      completeInitialSetup(): Promise<void>
      completeWorkspaceSetup(workspaceId: string): Promise<void>
      createWorkspace(name: string): Promise<WorkspaceSummary>
      renameWorkspace(workspaceId: string, name: string): Promise<WorkspaceSummary>
      archiveWorkspace(workspaceId: string): Promise<{ archived: true; activeWorkspaceId: string }>
      restoreWorkspace(workspaceId: string): Promise<WorkspaceSummary>
      selectWorkspace(workspaceId: string): Promise<WorkspaceSummary>
    }
  }
}

export {}
