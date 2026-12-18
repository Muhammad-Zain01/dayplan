import type { PeriodType } from './period'

export interface TodoistTask {
  id: string
  content: string
  description: string
  project_id: string | null
  labels: string[]
  priority: number
  due: { date: string; datetime?: string | null; string?: string | null } | null
  deadline?: { date: string } | null
  child_order?: number
  day_order?: number
  added_at?: string
  is_completed?: boolean
  completed_at?: string | null
}

export interface TodoistProject {
  id: string
  name: string
  is_inbox_project: boolean
  color?: string
}

export interface TodoistLabel {
  id?: string
  name: string
  color?: string
}

export interface TaskDraft {
  content: string
  description?: string
  project_id?: string | null
  due_date?: string | null
  priority?: number
  labels?: string[]
}

export interface TaskPatch {
  content?: string
  description?: string
  due_date?: string | null
  priority?: number
  labels?: string[]
}

export interface TaskTemplateTask {
  content: string
  priority: number
}

export interface TaskTemplate {
  id: string
  name: string
  tasks: TaskTemplateTask[]
  createdAt: string
  updatedAt: string
}

export interface TaskTemplateDraft {
  name: string
  tasks: TaskTemplateTask[]
}

export interface TaskTemplateRunResult {
  createdCount: number
  totalCount: number
  error?: string
}

export interface DashboardMetrics {
  openTasks: number
  dueToday: number
  overdue: number
  completedToday: number
  upcoming: TodoistTask[]
  recentCompletions: Array<{ date: string; count: number }>
  completionsByWeekday: Array<{ weekday: number; total: number; days: number }>
  activeTasksByPriority: Array<{ priority: number; count: number }>
  activeTasksByProject: Array<{ projectId: string | null; name: string; count: number }>
  refreshedAt: string
}

export type FocusSessionKind = 'focus' | 'break'
export type FocusSessionStatus = 'running' | 'paused' | 'completed' | 'ended_early'
export type FocusTimerStatus = 'idle' | FocusSessionStatus

export const FOCUS_TIMER_DURATION_LIMITS = {
  focus: { min: 1, max: 240 },
  break: { min: 1, max: 120 },
} as const

export interface FocusTimerPreferences {
  focusMinutes: number
  breakMinutes: number
}

export const DEFAULT_FOCUS_TIMER_PREFERENCES: FocusTimerPreferences = {
  focusMinutes: 30,
  breakMinutes: 5,
}

export interface FocusTimerSnapshot {
  sessionId: string | null
  workspaceId: string | null
  kind: FocusSessionKind | null
  status: FocusTimerStatus
  targetSeconds: number
  elapsedSeconds: number
  remainingSeconds: number
  updatedAt: string
}

export interface DailyFocusTotal {
  date: string
  seconds: number
}

export interface HourlyFocusTotal {
  hour: number
  seconds: number
}

export interface FocusDashboardMetrics {
  todaySeconds: number
  todayCompletedSessions: number
  recentFocusTime: DailyFocusTotal[]
  hourlyFocusTime: HourlyFocusTotal[]
  refreshedAt: string
}

/** Where a read-only view gets its data. Writes always go to local SQLite. */
export type ReadSource = 'local' | 'supabase'

export interface FocusCalendarBlock {
  intervalId: string
  sessionId: string
  kind: FocusSessionKind
  sessionStatus: FocusSessionStatus
  /** Local YYYY-MM-DD the segment belongs to. */
  date: string
  start: string
  end: string
  /** True while the timer is running. */
  open: boolean
}

export interface FocusCalendarDay {
  date: string
  focusSeconds: number
  breakSeconds: number
  sessionCount: number
}

export interface FocusCalendarRange {
  from: string
  to: string
  blocks: FocusCalendarBlock[]
  days: FocusCalendarDay[]
  totals: { focusSeconds: number; activeDays: number; bestDay: string | null }
  refreshedAt: string
}

export type GoalStatus = 'active' | 'completed' | 'missed' | 'dropped' | 'carried'

export interface Goal {
  id: string
  workspaceId: string
  periodType: PeriodType
  periodStart: string
  title: string
  targetValue: number
  unit: string
  /** Todoist API priority: 4 is P1, 1 is P4. */
  priority: number
  deadline: string
  status: GoalStatus
  completedAt: string | null
  parentGoalId: string | null
  carriedFromGoalId: string | null
  /** Set by a review; a reviewed goal is read-only. */
  reviewedAt: string | null
  createdAt: string
  updatedAt: string
}

export type GoalPace = 'ahead' | 'on_track' | 'behind'

export interface GoalProgress {
  value: number
  /** Can exceed 100. */
  percent: number
  remaining: number
  isOverdue: boolean
  pace: GoalPace
}

export interface GoalWithProgress extends Goal {
  progress: GoalProgress
  parentTitle: string | null
}

export interface GoalDraft {
  periodType: PeriodType
  periodStart: string
  title: string
  targetValue: number
  unit: string
  priority: number
  deadline: string
  parentGoalId?: string | null | undefined
}

export interface GoalProgressEntry {
  id: string
  goalId: string
  amount: number
  note: string | null
  recordedOn: string
  createdAt: string
}

export interface ProgressEntryDraft {
  amount: number
  note?: string | null | undefined
  recordedOn: string
}

export interface CurrentGoals {
  week: GoalWithProgress[]
  month: GoalWithProgress[]
  year: GoalWithProgress[]
}

export type ReviewOutcome = 'done' | 'not_done'
export type ReviewNextAction = 'carry' | 'drop'

/** An ended period that has goals and no saved review. */
export interface DueReview {
  periodType: PeriodType
  periodStart: string
  /** First day after the period. */
  periodEnd: string
  goalsTotal: number
  goalsCompleted: number
}

export interface ReviewDraftGoal {
  goal: GoalWithProgress
  suggestedOutcome: ReviewOutcome
}

export interface ReviewDraft {
  periodType: PeriodType
  periodStart: string
  periodEnd: string
  goals: ReviewDraftGoal[]
}

export interface ReviewItemInput {
  goalId: string
  outcome: ReviewOutcome
  nextAction: ReviewNextAction | null
}

export interface CompleteReviewInput {
  periodType: PeriodType
  periodStart: string
  items: ReviewItemInput[]
}

export interface PeriodReview {
  id: string
  periodType: PeriodType
  periodStart: string
  periodEnd: string
  goalsTotal: number
  goalsCompleted: number
  completedAt: string
}

export interface ReviewHistory {
  reviews: PeriodReview[]
  /** Ended periods that can still be reviewed, newest first. */
  pending: DueReview[]
}

export const APP_SECTIONS = ['dashboard', 'today', 'tasks', 'calendar', 'goals', 'focus', 'analytics', 'tools', 'settings'] as const
export type AppSection = typeof APP_SECTIONS[number]

export type AppearanceMode = 'system' | 'light' | 'dark'

export interface McpHttpStatus {
  enabled: boolean
  running: boolean
  url: string
  error: string | null
}

export interface WorkspaceSummary {
  id: string
  name: string
  createdAt: string
  updatedAt: string
  archivedAt: string | null
  todoistConfigured: boolean
}

export interface OwnerProfile {
  displayName: string | null
}

export interface WorkspaceSetupStatus {
  initialSetupRequired: boolean
  activeWorkspaceId: string
  activeWorkspace: WorkspaceSummary
  ownerProfile: OwnerProfile
}

export type SyncErrorCode =
  | 'auth_failed' | 'host_not_found' | 'network_unreachable' | 'timed_out' | 'tls_failed' | 'project_unavailable' | 'connection_lost'
  | 'too_many_connections' | 'database_not_found' | 'permission_denied' | 'schema_too_new' | 'schema_damaged' | 'missing_parent'
  | 'data_rejected' | 'storage_full' | 'not_backed_up' | 'unknown'

/** Safe to show: it never contains the connection string, user name, or password. */
export interface SupabaseConnectionStatus {
  configured: boolean
  host: string | null
  database: string | null
  lastTestedAt: string | null
}

export interface SyncRunResult {
  uploaded: Record<string, number>
  /** Changes of a timer that is still active. They upload once it ends. */
  skippedActive: number
  /** Records that are newer in Supabase and were left alone. */
  conflicts: number
  remaining: number
  durationMs: number
}

export type SyncState = 'not_configured' | 'idle' | 'syncing' | 'offline' | 'error' | 'needs_confirmation'

export interface SyncStatus {
  state: SyncState
  pendingChanges: number
  lastSuccessAt: string | null
  error: { code: SyncErrorCode; message: string } | null
  lastRun: SyncRunResult | null
  /** Records in Supabase that could not be read in the last Supabase view. */
  unreadableRecords: number
}

export type DifferenceCategory = 'matching' | 'waiting' | 'missing' | 'only_remote' | 'older' | 'newer'
export type DifferenceCounts = Record<DifferenceCategory, number>

export interface SyncTableDifference {
  table: string
  counts: DifferenceCounts
  /** Up to 50 record IDs for each category that needs attention. Never record contents. */
  samples: Partial<Record<DifferenceCategory, string[]>>
}

export interface SyncDifferenceReport {
  tables: SyncTableDifference[]
  totals: DifferenceCounts
  checkedAt: string
}
