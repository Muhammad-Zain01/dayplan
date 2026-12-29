import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { LoaderCircle, Timer, TriangleAlert } from 'lucide-react'
import { APP_SECTIONS } from '../../shared/domain'
import type { AppearanceMode, AppSection, DashboardMetrics, FocusDashboardMetrics, FocusTimerSnapshot, TaskDraft, TaskPatch, TodoistProject, TodoistTask, WorkspaceSetupStatus, WorkspaceSummary } from '../../shared/domain'
import { AppPageRouter } from './components/AppPageRouter'
import { ActivityProvider } from './modules/focus/ActivityDialog'
import { AppSidebar } from './components/AppSidebar'
import { TaskComposer } from './components/TaskComposer'
import { WorkspaceCreateDialog } from './components/WorkspaceCreateDialog'
import { WorkspaceOnboarding } from './components/WorkspaceOnboarding'
import { Button } from './components/ui/button'
import { ConfirmProvider, useConfirm } from './components/ui/confirm'
import { ReviewAlertBar } from './modules/reviews/ReviewAlertBar'
import { ReviewProvider } from './modules/reviews/ReviewProvider'
import { ReadSourceProvider, useReadSource } from './modules/sources/ReadSourceContext'
import { SYNC_SETTINGS_ID } from './modules/sync/SupabaseSyncCard'
import { SyncStatusProvider, useSyncStatus } from './modules/sync/SyncStatusContext'
import type { TaskSortState } from './pages/TasksPage'
import { formatClock, todayKey } from './lib/format'

export default function App() {
  return <ConfirmProvider><SyncStatusProvider><ReadSourceProvider><DayplanApp /></ReadSourceProvider></SyncStatusProvider></ConfirmProvider>
}

/** Pages that can show the Supabase backup. Opening any other page returns to local data. */
const SOURCE_SECTIONS: ReadonlySet<AppSection> = new Set(['calendar', 'goals', 'analytics', 'tools'])

function DayplanApp() {
  const confirm = useConfirm()
  const { setSource } = useReadSource()
  const { status: syncStatus } = useSyncStatus()
  const [appReady, setAppReady] = useState(false)
  const [setupStatus, setSetupStatus] = useState<WorkspaceSetupStatus | null>(null)
  const [workspaces, setWorkspaces] = useState<WorkspaceSummary[]>([])
  const [activeWorkspace, setActiveWorkspace] = useState<WorkspaceSummary | null>(null)
  const [ownerName, setOwnerName] = useState('')
  const [deviceTimer, setDeviceTimer] = useState<FocusTimerSnapshot | null>(null)
  const [workspaceCreateOpen, setWorkspaceCreateOpen] = useState(false)
  const [workspaceMenuOpen, setWorkspaceMenuOpen] = useState(false)
  const [collapsed,setCollapsed]=useState(()=>localStorage.getItem('sidebarCollapsed')==='true')
  const [section, setSection] = useState<AppSection>('dashboard')
  const [configured, setConfigured] = useState(false)
  const [tasks, setTasks] = useState<TodoistTask[]>([])
  const [projects, setProjects] = useState<TodoistProject[]>([])
  const [metrics, setMetrics] = useState<DashboardMetrics | null>(null)
  const [focusMetrics, setFocusMetrics] = useState<FocusDashboardMetrics | null>(null)
  const timerIsRunning = useRef(false)
  const [showCompletedTasks, setShowCompletedTasks] = useState(false)
  const [showCompletedToday, setShowCompletedToday] = useState(false)
  const [taskDateFilter, setTaskDateFilter] = useState<string | null>(todayKey)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [appearance, setAppearance] = useState<AppearanceMode>('system')
  const [composerOpen, setComposerOpen] = useState(false)
  const [editingTask, setEditingTask] = useState<TodoistTask | undefined>()
  const [search, setSearch] = useState('')
  const [todaySort, setTodaySort] = useState<TaskSortState>({ key: 'manual', direction: 'asc' })
  const [tasksSort, setTasksSort] = useState<TaskSortState>({ key: 'due', direction: 'asc' })

  const refreshFocusMetrics = useCallback(async (): Promise<void> => {
    setFocusMetrics(await window.dayplan.getFocusDashboardMetrics(90))
  }, [])

  useEffect(() => {
    let active = true
    void Promise.all([
      window.dayplan.getAppearance(),
      window.dayplan.getWorkspaceSetupStatus(),
      window.dayplan.listWorkspaces(),
    ]).then(([mode, setup, availableWorkspaces]) => {
      if (!active) return
      setAppearance(mode)
      setSetupStatus(setup)
      setWorkspaces(availableWorkspaces)
      setActiveWorkspace(setup.activeWorkspace)
      setOwnerName(setup.ownerProfile.displayName ?? '')
      setAppReady(true)
    }).catch((caught: unknown) => {
      if (!active) return
      setError(caught instanceof Error ? caught.message : 'Dayplan could not load your workspace.')
      setAppReady(true)
    })
    return () => { active = false }
  }, [])

  useEffect(() => {
    let active = true
    const handleTimerState = (snapshot: FocusTimerSnapshot): void => {
      setDeviceTimer(snapshot)
      timerIsRunning.current = snapshot.status === 'running'
      if (snapshot.status === 'completed' || snapshot.status === 'ended_early') {
        void refreshFocusMetrics()
          .catch((caught: unknown) => { if (active) setError(caught instanceof Error ? caught.message : 'Focus history could not be refreshed.') })
      }
    }
    const unsubscribe = window.dayplan.onFocusTimerState(handleTimerState)
    void window.dayplan.getFocusTimerState()
      .then((snapshot) => { if (active) handleTimerState(snapshot) })
      .catch((caught: unknown) => { if (active) setError(caught instanceof Error ? caught.message : 'Timer state could not be loaded.') })
    return () => { active = false; unsubscribe() }
  }, [refreshFocusMetrics])

  useEffect(() => {
    const systemTheme = window.matchMedia('(prefers-color-scheme: dark)')
    const applyTheme = (): void => {
      document.documentElement.dataset.theme = appearance === 'system'
        ? systemTheme.matches ? 'dark' : 'light'
        : appearance
    }
    applyTheme()
    if (appearance !== 'system') return
    systemTheme.addEventListener('change', applyTheme)
    return () => systemTheme.removeEventListener('change', applyTheme)
  }, [appearance])

  const refresh = useCallback(async (target: AppSection = section): Promise<void> => {
    setLoading(true)
    setError(null)
    try {
      setFocusMetrics(await window.dayplan.getFocusDashboardMetrics(90))
      const status = await window.dayplan.getTodoistStatus()
      setConfigured(status.configured)
      if (!status.configured) {
        setMetrics(null)
        setTasks([])
        setProjects([])
        return
      }
      if (target === 'today' || target === 'tasks') setProjects(await window.dayplan.listProjects())
      if (target === 'dashboard' || target === 'analytics') setMetrics(await window.dayplan.getDashboardMetrics())
      if (target === 'today') {
        if (showCompletedToday) {
          const now = new Date()
          const since = new Date(now.getFullYear(), now.getMonth(), now.getDate())
          const until = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
          setTasks(await window.dayplan.listCompletedTasks(since.toISOString(), until.toISOString()))
        } else {
          setTasks(await window.dayplan.listTasks())
        }
      }
      if (target === 'tasks') {
        if (showCompletedTasks) {
          const until = new Date()
          const since = new Date(until.getFullYear(), until.getMonth(), until.getDate() - 89)
          setTasks(await window.dayplan.listCompletedTasks(since.toISOString(), until.toISOString()))
        } else {
          setTasks(await window.dayplan.listTasks())
        }
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Dayplan could not load your Todoist data.')
    } finally {
      setLoading(false)
    }
  }, [section, showCompletedTasks, showCompletedToday])

  useEffect(() => {
    if (!appReady || setupStatus?.initialSetupRequired || section === 'tools' || section === 'calendar' || section === 'goals') return
    void refresh(section)
  }, [appReady, setupStatus?.initialSetupRequired, refresh, section])

  useEffect(() => {
    const interval = setInterval(() => {
      if (!timerIsRunning.current) return
      void refreshFocusMetrics()
        .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : 'Focus history could not be refreshed.'))
    }, 60_000)
    return () => clearInterval(interval)
  }, [refreshFocusMetrics])

  useEffect(() => {
    const handleNavigate = (event: Event): void => {
      const target = (event as CustomEvent<AppSection>).detail
      if (APP_SECTIONS.includes(target)) navigate(target)
    }
    window.addEventListener('dayplan:navigate', handleNavigate)
    return () => window.removeEventListener('dayplan:navigate', handleNavigate)
  }, [])

  const visibleTasks = useMemo(() => {
    const query = search.trim().toLocaleLowerCase()
    const filtered = tasks.filter((task) => {
      if (section === 'today') {
        if (showCompletedToday) return !query || `${task.content} ${task.description} ${task.labels.join(' ')}`.toLocaleLowerCase().includes(query)
        const due = task.due?.date
        if (!due || due > todayKey()) return false
      }
      if (section === 'tasks' && taskDateFilter && task.due?.date !== taskDateFilter) return false
      return !query || `${task.content} ${task.description} ${task.labels.join(' ')}`.toLocaleLowerCase().includes(query)
    })
    return filtered
  }, [section, search, showCompletedToday, taskDateFilter, tasks])

  async function saveTask(draft: TaskDraft | TaskPatch, taskId?: string): Promise<void> {
    if (taskId) await window.dayplan.updateTask(taskId, draft as TaskPatch)
    else await window.dayplan.createTask(draft as TaskDraft)
    await refresh(section)
  }

  async function reorderTask(taskId: string, position: number): Promise<void> {
    await window.dayplan.reorderTask(taskId, position)
    await refresh(section)
  }

  async function completeTask(task: TodoistTask): Promise<void> {
    await window.dayplan.completeTask(task.id)
    await refresh(section)
  }

  async function reopenTask(task: TodoistTask): Promise<void> {
    await window.dayplan.reopenTask(task.id)
    await refresh(section)
  }

  async function deleteTask(task: TodoistTask): Promise<void> {
    const accepted = await confirm({ title: 'Delete task?', description: `“${task.content}” and all of its subtasks will be deleted from Todoist.`, confirmLabel: 'Delete task', destructive: true })
    if (!accepted) return
    await window.dayplan.deleteTask(task.id)
    await refresh(section)
  }

  async function changeWorkspace(workspaceId: string): Promise<void> {
    if (workspaceId === activeWorkspace?.id) return
    setLoading(true)
    setTasks([])
    setProjects([])
    setMetrics(null)
    setFocusMetrics(null)
    setError(null)
    try {
      const selected = await window.dayplan.selectWorkspace(workspaceId)
      setActiveWorkspace(selected)
      setWorkspaces(await window.dayplan.listWorkspaces())
      await refresh(section)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The workspace could not be changed.')
      setLoading(false)
    }
  }

  async function finishInitialSetup(): Promise<void> {
    const [status, availableWorkspaces] = await Promise.all([
      window.dayplan.getWorkspaceSetupStatus(),
      window.dayplan.listWorkspaces(),
    ])
    setSetupStatus(status)
    setActiveWorkspace(status.activeWorkspace)
    setOwnerName(status.ownerProfile.displayName ?? '')
    setWorkspaces(availableWorkspaces)
    setConfigured(status.activeWorkspace.todoistConfigured)
    await refresh('dashboard')
  }

  async function handleWorkspaceCreated(workspace: WorkspaceSummary): Promise<void> {
    setActiveWorkspace(workspace)
    setSection('dashboard')
    setTasks([])
    setMetrics(null)
    setWorkspaces(await window.dayplan.listWorkspaces())
    await refresh('dashboard')
  }

  async function handleWorkspaceArchived(): Promise<void> {
    const [status, availableWorkspaces] = await Promise.all([
      window.dayplan.getWorkspaceSetupStatus(),
      window.dayplan.listWorkspaces(),
    ])
    setActiveWorkspace(status.activeWorkspace)
    setWorkspaces(availableWorkspaces)
    await refresh(section)
  }

  async function saveOwnerName(name: string): Promise<void> {
    const profile = await window.dayplan.setOwnerName(name)
    setOwnerName(profile.displayName ?? '')
  }

  async function renameActiveWorkspace(name: string): Promise<void> {
    if (!activeWorkspace) return
    const updated = await window.dayplan.renameWorkspace(activeWorkspace.id, name)
    setActiveWorkspace(updated)
    setWorkspaces(await window.dayplan.listWorkspaces())
  }

  async function restoreWorkspace(workspaceId: string): Promise<void> {
    await window.dayplan.restoreWorkspace(workspaceId)
    setWorkspaces(await window.dayplan.listWorkspaces())
  }

  function openCreateTask(): void {
    setEditingTask(undefined)
    setComposerOpen(true)
  }

  function openEditTask(task: TodoistTask): void {
    setEditingTask(task)
    setComposerOpen(true)
  }

  function navigate(target: AppSection): void {
    setSearch('')
    if (target === 'today') setShowCompletedToday(false)
    if (!SOURCE_SECTIONS.has(target)) setSource('local')
    setSection(target)
  }

  function openSyncStatus(): void {
    if (syncStatus?.goalConflicts) return navigate('goals')
    navigate('settings')
    window.setTimeout(() => document.getElementById(SYNC_SETTINGS_ID)?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 50)
  }

  if (!appReady) return <main className="grid min-h-screen place-items-center bg-background text-muted-foreground"><LoaderCircle size={18} className="animate-spin" aria-label="Loading" /></main>
  if (setupStatus?.initialSetupRequired) return <WorkspaceOnboarding setup={setupStatus} onComplete={finishInitialSetup} />

  const timerElsewhere = deviceTimer && (deviceTimer.status === 'running' || deviceTimer.status === 'paused') && deviceTimer.workspaceId !== activeWorkspace?.id
  const showingToday = section === 'today'

  return (
    <ReviewProvider workspaceId={activeWorkspace?.id ?? null}><div className={`app-shell min-h-screen bg-background text-foreground ${collapsed?"rail":""}`}>
      <AppSidebar
        collapsed={collapsed}
        toggle={()=>{localStorage.setItem('sidebarCollapsed',String(!collapsed));setCollapsed(!collapsed)}}
        section={section}
        todayCount={metrics ? metrics.dueToday + metrics.overdue : null}
        timer={deviceTimer}
        ownerName={ownerName}
        activeWorkspace={activeWorkspace}
        workspaces={workspaces}
        onNavigate={navigate}
        onSelectWorkspace={changeWorkspace}
        onCreateWorkspace={() => setWorkspaceCreateOpen(true)}
        onOpenSyncStatus={openSyncStatus}
      />

      <main className="main-content ml-[220px] min-h-screen rail:ml-[64px]">
        <div className="mx-auto w-full max-w-[1280px] px-8 pb-10 pt-8 max-[960px]:px-5 max-[960px]:pt-6">
          <ReviewAlertBar />
          {timerElsewhere && <div className="animate-rise mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-2.5 text-[13px] shadow-card">
            <span className="flex items-center gap-2"><Timer size={15} className="text-[var(--chart-focus)]" />{deviceTimer.kind === 'break' ? 'Break' : 'Focus'} {deviceTimer.status === 'running' ? <span className="tabular font-medium">{formatClock(deviceTimer.remainingSeconds)}</span> : 'paused'} in <strong className="font-medium">{workspaces.find((workspace) => workspace.id === deviceTimer.workspaceId)?.name ?? 'another workspace'}</strong></span>
            <Button size="sm" variant="outline" onClick={() => deviceTimer.workspaceId && void changeWorkspace(deviceTimer.workspaceId)}>Switch</Button>
          </div>}
          {error && <div role="alert" className="animate-rise mb-4 flex items-center justify-between gap-3 rounded-xl border border-destructive/20 bg-destructive-soft px-4 py-2.5 text-[13px] text-destructive">
            <span className="flex items-center gap-2"><TriangleAlert size={15} />{error}</span>
            <Button size="sm" variant="outline" onClick={() => void refresh(section)}>Retry</Button>
          </div>}
          <ActivityProvider workspaceId={activeWorkspace?.id ?? null} key={`${section}:${activeWorkspace?.id ?? ''}`}>
            <AppPageRouter
              section={section}
              configured={configured}
              onNavigate={navigate}
              dashboard={{ metrics, focusMetrics, loading, ownerName, onNavigate: navigate, onCreate: openCreateTask }}
              analytics={{ metrics, focusMetrics, loading }}
              focus={{ metrics: focusMetrics, onMetricsRefresh: refreshFocusMetrics }}
              tasks={{
                mode: showingToday ? 'today' : 'tasks',
                tasks: visibleTasks,
                projects,
                loading,
                search,
                showCompleted: showingToday ? showCompletedToday : showCompletedTasks,
                dateFilter: taskDateFilter,
                sort: showingToday ? todaySort : tasksSort,
                onSortChange: showingToday ? setTodaySort : setTasksSort,
                onDateFilterChange: setTaskDateFilter,
                onShowCompleted: showingToday ? setShowCompletedToday : setShowCompletedTasks,
                onSearch: setSearch,
                onCreate: openCreateTask,
                onEdit: openEditTask,
                onComplete: completeTask,
                onReopen: reopenTask,
                onDelete: deleteTask,
                onReorder: reorderTask,
              }}
              settings={activeWorkspace && {
                configured,
                appearance,
                onAppearanceChange: setAppearance,
                ownerName,
                activeWorkspace,
                workspaces,
                onOwnerNameSave: saveOwnerName,
                onWorkspaceRename: renameActiveWorkspace,
                onWorkspaceArchive: handleWorkspaceArchived,
                onWorkspaceRestore: restoreWorkspace,
                onCreateWorkspace: () => setWorkspaceCreateOpen(true),
                onSaved: () => { setSection('dashboard'); void refresh('dashboard') },
                onRemoved: () => { setConfigured(false); setSection('settings') },
              }}
            />
          </ActivityProvider>
        </div>
      </main>

      <TaskComposer open={composerOpen} task={editingTask} onOpenChange={setComposerOpen} onSave={saveTask} />
      <WorkspaceCreateDialog open={workspaceCreateOpen} onOpenChange={setWorkspaceCreateOpen} onCreated={handleWorkspaceCreated} />
    </div></ReviewProvider>
  )
}
