import { useState } from 'react'
import { BarChart3, CalendarDays, CalendarRange, Check, ChevronsUpDown, LayoutDashboard, ListTodo, Plus, Settings2, Target, Timer, Wrench, type LucideIcon } from 'lucide-react'
import type { AppSection, FocusTimerSnapshot, WorkspaceSummary } from '../../../shared/domain'
import dayplanLogoDark from '../../../../assets/branding/dayplan-logo-dark.svg'
import dayplanLogoLight from '../../../../assets/branding/dayplan-logo-light.svg'
import dayplanMarkDark from '../../../../assets/branding/dayplan-mark-dark.svg'
import dayplanMarkLight from '../../../../assets/branding/dayplan-mark-light.svg'
import { formatClock } from '@/lib/format'
import { cn } from '@/lib/utils'
import { SyncStatusButton } from '@/modules/sync/SyncStatusButton'
import { Popover, PopoverContent, PopoverTrigger } from './ui/popover'

const NAVIGATION: Array<{ id: AppSection; label: string; icon: LucideIcon }> = [
  { id: 'dashboard', label: 'Home', icon: LayoutDashboard },
  { id: 'today', label: 'Today', icon: CalendarDays },
  { id: 'tasks', label: 'Tasks', icon: ListTodo },
  { id: 'calendar', label: 'Calendar', icon: CalendarRange },
  { id: 'goals', label: 'Goals', icon: Target },
  { id: 'focus', label: 'Focus', icon: Timer },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'tools', label: 'Tools', icon: Wrench },
]

interface AppSidebarProps {
  section: AppSection
  todayCount: number | null
  timer: FocusTimerSnapshot | null
  ownerName: string
  activeWorkspace: WorkspaceSummary | null
  workspaces: WorkspaceSummary[]
  onNavigate: (section: AppSection) => void
  onSelectWorkspace: (workspaceId: string) => Promise<void>
  onCreateWorkspace: () => void
  onOpenBackupSettings: () => void
}

export function AppSidebar({ section, todayCount, timer, ownerName, activeWorkspace, workspaces, onNavigate, onSelectWorkspace, onCreateWorkspace, onOpenBackupSettings }: AppSidebarProps) {
  const [menuOpen, setMenuOpen] = useState(false)
  const timerActive = timer?.status === 'running' || timer?.status === 'paused'

  return <aside className="sidebar fixed inset-y-0 left-0 z-20 flex w-[220px] flex-col bg-sidebar px-3 pb-3 pt-5 max-[960px]:w-[64px] max-[960px]:items-center max-[960px]:px-2">
    <div className="mb-6 px-2 max-[960px]:px-0">
      <div className="max-[960px]:hidden">
        <img src={dayplanLogoLight} alt="Dayplan" className="h-8 w-[132px] object-contain object-left dark:hidden" />
        <img src={dayplanLogoDark} alt="Dayplan" className="hidden h-8 w-[132px] object-contain object-left dark:block" />
      </div>
      <div className="hidden max-[960px]:block">
        <img src={dayplanMarkLight} alt="Dayplan" className="h-8 w-8 dark:hidden" />
        <img src={dayplanMarkDark} alt="Dayplan" className="hidden h-8 w-8 dark:block" />
      </div>
    </div>

    <nav className="grid gap-0.5" aria-label="Main navigation">
      {NAVIGATION.map(({ id, label, icon: Icon }) => {
        const selected = section === id
        return <button key={id} type="button" onClick={() => onNavigate(id)} aria-current={selected ? 'page' : undefined} title={label} className={cn(
          'group relative flex h-9 items-center gap-2.5 rounded-[10px] px-2.5 text-[13px] font-medium transition-[background-color,color] duration-150 active:scale-[0.98] max-[960px]:w-10 max-[960px]:justify-center max-[960px]:px-0',
          selected ? 'bg-card text-foreground shadow-card ring-1 ring-border' : 'text-muted-foreground hover:bg-accent hover:text-foreground',
        )}>
          <Icon size={16} strokeWidth={selected ? 2.2 : 1.9} className={cn('transition-transform duration-200 group-hover:scale-105', selected && 'text-primary')} />
          <span className="max-[960px]:hidden">{label}</span>
          {id === 'today' && todayCount !== null && todayCount > 0 && <span className="tabular ml-auto rounded-md bg-secondary px-1.5 text-[11px] font-medium leading-5 text-muted-foreground max-[960px]:absolute max-[960px]:-right-1 max-[960px]:-top-1 max-[960px]:bg-primary max-[960px]:px-1 max-[960px]:text-[9px] max-[960px]:leading-4 max-[960px]:text-primary-foreground">{todayCount}</span>}
          {id === 'focus' && timerActive && <span className={cn('tabular ml-auto flex items-center gap-1 text-[11px] font-medium max-[960px]:absolute max-[960px]:right-0.5 max-[960px]:top-0.5', timer.kind === 'break' ? 'text-primary' : 'text-[var(--chart-focus)]')}>
            <span className={cn('h-1.5 w-1.5 rounded-full bg-current', timer.status === 'running' && 'live-dot')} />
            <span className="max-[960px]:hidden">{formatClock(timer.remainingSeconds)}</span>
          </span>}
        </button>
      })}
    </nav>

    <div className="mt-auto grid gap-0.5">
      <SyncStatusButton onOpen={onOpenBackupSettings} />
      <button type="button" onClick={() => onNavigate('settings')} title="Settings" aria-current={section === 'settings' ? 'page' : undefined} className={cn('group flex h-9 items-center gap-2.5 rounded-[10px] px-2.5 text-[13px] font-medium transition-colors max-[960px]:w-10 max-[960px]:justify-center max-[960px]:px-0', section === 'settings' ? 'bg-card text-foreground shadow-card ring-1 ring-border' : 'text-muted-foreground hover:bg-accent hover:text-foreground')}>
        <Settings2 size={16} className="transition-transform duration-500 group-hover:rotate-90" /><span className="max-[960px]:hidden">Settings</span>
      </button>
      <Popover open={menuOpen} onOpenChange={setMenuOpen}>
        <PopoverTrigger asChild>
          <button type="button" aria-label="Switch workspace" className="mt-1 flex h-11 w-full items-center gap-2.5 rounded-[10px] px-2 text-left transition-colors hover:bg-accent data-[state=open]:bg-accent max-[960px]:w-10 max-[960px]:justify-center max-[960px]:px-0">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-primary to-[color-mix(in_srgb,var(--primary)_60%,#f58234)] text-xs font-semibold text-white shadow-sm">{(activeWorkspace?.name ?? ownerName).slice(0, 1).toLocaleUpperCase() || 'D'}</span>
            <span className="min-w-0 flex-1 max-[960px]:hidden">
              <span className="block truncate text-[13px] font-medium">{activeWorkspace?.name ?? 'Workspace'}</span>
              <span className="block truncate text-[11px] text-muted-foreground">{ownerName || 'Your profile'}</span>
            </span>
            <ChevronsUpDown size={14} className="shrink-0 text-subtle-foreground max-[960px]:hidden" />
          </button>
        </PopoverTrigger>
        <PopoverContent side="top" align="start" collisionPadding={10} className="w-[220px] p-1">
          <div className="px-2 pb-1 pt-1.5 text-[11px] font-medium text-subtle-foreground">Workspaces</div>
          {workspaces.map((workspace) => <button key={workspace.id} type="button" className="flex h-8 w-full items-center gap-2 rounded-lg px-2 text-left text-[13px] transition-colors hover:bg-accent" onClick={() => { void onSelectWorkspace(workspace.id).finally(() => setMenuOpen(false)) }}>
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-secondary text-[10px] font-semibold text-muted-foreground">{workspace.name.slice(0, 1).toLocaleUpperCase()}</span>
            <span className="flex-1 truncate">{workspace.name}</span>
            {workspace.id === activeWorkspace?.id && <Check size={14} className="shrink-0 text-primary" />}
          </button>)}
          <div className="my-1 h-px bg-border" />
          <button type="button" className="flex h-8 w-full items-center gap-2 rounded-lg px-2 text-left text-[13px] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground" onClick={() => { setMenuOpen(false); onCreateWorkspace() }}><Plus size={14} />New workspace</button>
          <button type="button" className="flex h-8 w-full items-center gap-2 rounded-lg px-2 text-left text-[13px] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground" onClick={() => { setMenuOpen(false); onNavigate('settings') }}><Settings2 size={14} />Settings</button>
        </PopoverContent>
      </Popover>
    </div>
  </aside>
}
