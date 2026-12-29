import { Fragment, useState } from 'react'
import { PanelLeftClose,PanelLeftOpen,BarChart3, CalendarDays, CalendarRange, Check, ChevronsUpDown, LayoutDashboard, ListTodo, Plus, Settings2, Target, Timer, Wrench, type LucideIcon } from 'lucide-react'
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
  { id: 'goals', label: 'Goals', icon: Target },
  { id: 'calendar', label: 'Calendar', icon: CalendarRange },
  { id: 'focus', label: 'Focus', icon: Timer },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'tools', label: 'Tools', icon: Wrench },
]

const headings: Partial<Record<AppSection,string>>={dashboard:'Overview',tasks:'Planning',focus:'Productivity',tools:'Utilities'}

interface AppSidebarProps {
  collapsed:boolean
  toggle:()=>void
  section: AppSection
  todayCount: number | null
  timer: FocusTimerSnapshot | null
  ownerName: string
  activeWorkspace: WorkspaceSummary | null
  workspaces: WorkspaceSummary[]
  onNavigate: (section: AppSection) => void
  onSelectWorkspace: (workspaceId: string) => Promise<void>
  onCreateWorkspace: () => void
  onOpenSyncStatus: () => void
}

export function AppSidebar({ collapsed,toggle,section, todayCount, timer, ownerName, activeWorkspace, workspaces, onNavigate, onSelectWorkspace, onCreateWorkspace, onOpenSyncStatus }: AppSidebarProps) {
  const [menuOpen, setMenuOpen] = useState(false)
  const timerActive = timer?.status === 'running' || timer?.status === 'paused'

  return <aside className="sidebar fixed inset-y-0 left-0 z-20 flex w-[220px] flex-col overflow-y-auto [scrollbar-width:none] bg-sidebar px-3 pb-3 pt-5 rail:w-[64px] rail:items-center rail:px-2">
    <div className="mb-2 flex items-center justify-between px-2 rail:flex-col rail:px-0">
      <button title={collapsed?'Expand sidebar':'Collapse sidebar'} aria-label={collapsed?'Expand sidebar':'Collapse sidebar'} onClick={toggle} className="order-last rounded-lg p-1.5 text-muted-foreground hover:bg-accent max-[960px]:hidden">{collapsed?<PanelLeftOpen size={16}/>:<PanelLeftClose size={16}/>}</button>
      <div className="rail:hidden">
        <img src={dayplanLogoLight} alt="Dayplan" className="h-8 w-[132px] object-contain object-left dark:hidden" />
        <img src={dayplanLogoDark} alt="Dayplan" className="hidden h-8 w-[132px] object-contain object-left dark:block" />
      </div>
      <div className="hidden rail:block">
        <img src={dayplanMarkLight} alt="Dayplan" className="h-8 w-8 dark:hidden" />
        <img src={dayplanMarkDark} alt="Dayplan" className="hidden h-8 w-8 dark:block" />
      </div>
    </div>

    <nav className="grid gap-0.5" aria-label="Main navigation">
      {NAVIGATION.map(({ id, label, icon: Icon }) => {
        const selected = section === id
        return <Fragment key={id}>
          {headings[id]&&<div className="mb-1 mt-3 px-2.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground rail:hidden">{headings[id]}</div>}
          <button aria-label={label} type="button" onClick={() => onNavigate(id)} aria-current={selected ? 'page' : undefined} title={label} className={cn(
          'group relative flex h-9 focus-visible:outline-offset-0 items-center gap-2.5 rounded-[10px] px-2.5 text-[13px] font-medium transition-[background-color,color] duration-150 active:scale-[0.98] rail:w-10 rail:justify-center rail:px-0',
          selected ? 'bg-primary-soft text-primary' : 'text-muted-foreground hover:bg-accent hover:text-foreground',
        )}>
          <Icon size={16} strokeWidth={selected ? 2.2 : 1.9} className={cn('transition-transform duration-200 group-hover:scale-105', selected && 'text-primary')} />
          <span className="rail:hidden">{label}</span>
          {id === 'today' && todayCount !== null && todayCount > 0 && <span className="tabular ml-auto rounded-md bg-secondary px-1.5 text-[11px] font-medium leading-5 text-muted-foreground rail:absolute rail:-right-1 rail:-top-1 rail:bg-primary rail:px-1 rail:text-[9px] rail:leading-4 rail:text-primary-foreground">{todayCount}</span>}
          {id === 'focus' && timerActive && <span className={cn('tabular ml-auto flex items-center gap-1 text-[11px] font-medium rail:absolute rail:right-0.5 rail:top-0.5', timer.kind === 'break' ? 'text-primary' : 'text-[var(--chart-focus)]')}>
            <span className={cn('h-1.5 w-1.5 rounded-full bg-current', timer.status === 'running' && 'live-dot')} />
            <span className="rail:hidden">{formatClock(timer.remainingSeconds)}</span>
          </span>}
        </button></Fragment>
      })}
    </nav>

    <div className="mt-auto grid gap-0.5 pt-3">
      <SyncStatusButton onOpen={onOpenSyncStatus} />
      <button type="button" onClick={() => onNavigate('settings')} title="Settings" aria-current={section === 'settings' ? 'page' : undefined} className={cn('group flex h-9 items-center gap-2.5 rounded-[10px] px-2.5 text-[13px] font-medium transition-colors rail:w-10 rail:justify-center rail:px-0', section === 'settings' ? 'bg-primary-soft text-primary' : 'text-muted-foreground hover:bg-accent hover:text-foreground')}>
        <Settings2 size={16} className="transition-transform duration-500 group-hover:rotate-90" /><span className="rail:hidden">Settings</span>
      </button>
      <Popover open={menuOpen} onOpenChange={setMenuOpen}>
        <PopoverTrigger asChild>
          <button type="button" aria-label="Switch workspace" className="mt-1 flex h-11 w-full items-center gap-2.5 rounded-[10px] px-2 text-left transition-colors hover:bg-accent data-[state=open]:bg-accent rail:w-10 rail:justify-center rail:px-0">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-primary to-[color-mix(in_srgb,var(--primary)_60%,#f58234)] text-xs font-semibold text-white shadow-sm">{(activeWorkspace?.name ?? ownerName).slice(0, 1).toLocaleUpperCase() || 'D'}</span>
            <span className="min-w-0 flex-1 rail:hidden">
              <span className="block truncate text-[13px] font-medium">{activeWorkspace?.name ?? 'Workspace'}</span>
              <span className="block truncate text-[11px] text-muted-foreground">{ownerName || 'Your profile'}</span>
            </span>
            <ChevronsUpDown size={14} className="shrink-0 text-subtle-foreground rail:hidden" />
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
