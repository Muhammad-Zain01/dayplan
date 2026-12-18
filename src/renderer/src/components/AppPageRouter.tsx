import type { ComponentProps } from 'react'
import { ListChecks, Unplug } from 'lucide-react'
import type { AppSection } from '../../../shared/domain'
import { CalendarPage } from '@/modules/calendar/CalendarPage'
import { GoalsPage } from '@/modules/goals/GoalsPage'
import { ProductivityToolRegistry } from '@/modules/tools/ProductivityToolRegistry'
import { TaskTemplateToolView } from '@/modules/tools/TaskTemplateToolView'
import { ToolsPage } from '@/modules/tools/ToolsPage'
import { AnalyticsPage } from '@/pages/AnalyticsPage'
import { DashboardPage } from '@/pages/DashboardPage'
import { FocusPage } from '@/pages/FocusPage'
import { SettingsPage } from '@/pages/SettingsPage'
import { TasksPage } from '@/pages/TasksPage'
import { Button } from './ui/button'

const productivityToolRegistry = new ProductivityToolRegistry([{
  id: 'task-templates',
  name: 'Task templates',
  description: 'Save a list of task titles, then choose a date to add them to Todoist.',
  category: 'planning',
  icon: ListChecks,
  View: TaskTemplateToolView,
  supportsBackupView: true,
}])

const TODOIST_SECTIONS: ReadonlySet<AppSection> = new Set(['dashboard', 'today', 'tasks', 'analytics'])

interface AppPageRouterProps {
  section: AppSection
  configured: boolean
  onNavigate: (section: AppSection) => void
  dashboard: ComponentProps<typeof DashboardPage>
  analytics: ComponentProps<typeof AnalyticsPage>
  focus: ComponentProps<typeof FocusPage>
  tasks: ComponentProps<typeof TasksPage>
  settings: ComponentProps<typeof SettingsPage> | null
}

export function AppPageRouter({ section, configured, onNavigate, dashboard, analytics, focus, tasks, settings }: AppPageRouterProps) {
  if (!configured && TODOIST_SECTIONS.has(section)) return <ConnectTodoist onOpenSettings={() => onNavigate('settings')} />
  switch (section) {
    case 'dashboard': return <DashboardPage {...dashboard} />
    case 'calendar': return <CalendarPage />
    case 'goals': return <GoalsPage />
    case 'analytics': return <AnalyticsPage {...analytics} />
    case 'focus': return <FocusPage {...focus} />
    case 'tools': return <ToolsPage registry={productivityToolRegistry} connected={configured} />
    case 'settings': return settings && <SettingsPage {...settings} />
    case 'today':
    case 'tasks': return <TasksPage {...tasks} />
  }
}

function ConnectTodoist({ onOpenSettings }: { onOpenSettings: () => void }) {
  return <div className="animate-rise mx-auto flex min-h-[70vh] max-w-sm flex-col items-center justify-center text-center">
    <div className="relative mb-6">
      <div className="absolute inset-0 -m-6 rounded-full bg-primary opacity-15 blur-2xl" />
      <div className="relative flex h-14 w-14 items-center justify-center rounded-2xl border border-border bg-card text-primary shadow-raised"><Unplug size={22} /></div>
    </div>
    <h1 className="text-2xl font-semibold tracking-[-0.035em]">Connect Todoist</h1>
    <p className="mt-2 text-[13px] leading-6 text-muted-foreground">Add your API token to bring in your tasks.</p>
    <Button size="lg" className="mt-6" onClick={onOpenSettings}>Open settings</Button>
  </div>
}
