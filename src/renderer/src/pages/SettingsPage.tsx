import { useEffect, useState } from 'react'
import { Bell, Check, CloudUpload, FolderKanban, LoaderCircle, LogOut, Monitor, Moon, Palette, Plus, Server, ShieldCheck, Sun, UserRound, type LucideIcon } from 'lucide-react'
import { agentPrompt, DEFAULT_MCP_URL } from '../../../shared/agentPrompt'
import type { AppearanceMode, McpHttpStatus, WorkspaceSummary } from '../../../shared/domain'
import { PageHeader } from '@/components/PageHeader'
import { CopyButton } from '@/components/CopyButton'
import { SettingsRow, SettingsSection, StatusPill } from '@/components/SettingsSection'
import { Button } from '@/components/ui/button'
import { useConfirm } from '@/components/ui/confirm'
import { Notice } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { cn } from '@/lib/utils'
import { SupabaseSyncCard, SYNC_SETTINGS_ID } from '@/modules/sync/SupabaseSyncCard'

interface SettingsPageProps {
  configured: boolean
  appearance: AppearanceMode
  onAppearanceChange: (mode: AppearanceMode) => void
  ownerName: string
  activeWorkspace: WorkspaceSummary
  workspaces: WorkspaceSummary[]
  onOwnerNameSave: (name: string) => Promise<void>
  onWorkspaceRename: (name: string) => Promise<void>
  onWorkspaceArchive: () => Promise<void>
  onWorkspaceRestore: (workspaceId: string) => Promise<void>
  onCreateWorkspace: () => void
  onSaved: () => void
  onRemoved: () => void
}

const SECTIONS: Array<{ id: string; label: string; icon: LucideIcon }> = [
  { id: 'settings-todoist', label: 'Todoist', icon: ShieldCheck },
  { id: 'settings-profile', label: 'Profile', icon: UserRound },
  { id: 'settings-workspaces', label: 'Workspaces', icon: FolderKanban },
  { id: 'settings-appearance', label: 'Appearance', icon: Palette },
  { id: 'settings-notifications', label: 'Notifications', icon: Bell },
  { id: SYNC_SETTINGS_ID, label: 'Backup and sync', icon: CloudUpload },
  { id: 'settings-mcp', label: 'Local MCP', icon: Server },
]

const errorMessage = (caught: unknown, fallback: string): string => caught instanceof Error ? caught.message : fallback

export function SettingsPage({ configured, appearance, onAppearanceChange, ownerName, activeWorkspace, workspaces, onOwnerNameSave, onWorkspaceRename, onWorkspaceArchive, onWorkspaceRestore, onCreateWorkspace, onSaved, onRemoved }: SettingsPageProps) {
  const confirm = useConfirm()
  const [activeSection, setActiveSection] = useState(SECTIONS[0]!.id)
  const [ownerNameDraft, setOwnerNameDraft] = useState(ownerName)
  const [workspaceNameDraft, setWorkspaceNameDraft] = useState(activeWorkspace.name)
  const [profileSaving, setProfileSaving] = useState(false)
  const [profileSaved, setProfileSaved] = useState(false)
  const [workspaceSaving, setWorkspaceSaving] = useState(false)
  const [profileError, setProfileError] = useState<string | null>(null)
  const [workspaceError, setWorkspaceError] = useState<string | null>(null)
  const [archivedWorkspaces, setArchivedWorkspaces] = useState<WorkspaceSummary[]>([])
  const [token, setToken] = useState('')
  const [saving, setSaving] = useState(false)
  const [testing, setTesting] = useState(false)
  const [status, setStatus] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [appearanceSaving, setAppearanceSaving] = useState(false)
  const [appearanceError, setAppearanceError] = useState<string | null>(null)
  const [notificationTesting, setNotificationTesting] = useState(false)
  const [notificationStatus, setNotificationStatus] = useState<string | null>(null)
  const [notificationError, setNotificationError] = useState<string | null>(null)
  const [mcpStatus, setMcpStatus] = useState<McpHttpStatus | null>(null)
  const [mcpLoading, setMcpLoading] = useState(true)
  const [mcpSaving, setMcpSaving] = useState(false)
  const [mcpError, setMcpError] = useState<string | null>(null)

  useEffect(() => setOwnerNameDraft(ownerName), [ownerName])
  useEffect(() => setWorkspaceNameDraft(activeWorkspace.name), [activeWorkspace.id, activeWorkspace.name])

  useEffect(() => {
    let active = true
    void window.dayplan.listWorkspaces(true)
      .then((items) => { if (active) setArchivedWorkspaces(items.filter((workspace) => workspace.archivedAt !== null)) })
      .catch((caught: unknown) => { if (active) setWorkspaceError(errorMessage(caught, 'Archived workspaces could not be loaded.')) })
    void window.dayplan.getMcpHttpStatus()
      .then((current) => { if (active) setMcpStatus(current) })
      .catch((caught: unknown) => { if (active) setMcpError(errorMessage(caught, 'MCP server status could not be loaded.')) })
      .finally(() => { if (active) setMcpLoading(false) })
    return () => { active = false }
  }, [])

  useEffect(() => {
    const observer = new IntersectionObserver((entries) => {
      const visible = entries.filter((entry) => entry.isIntersecting).sort((left, right) => left.boundingClientRect.top - right.boundingClientRect.top)[0]
      if (visible) setActiveSection(visible.target.id)
    }, { rootMargin: '-10% 0px -65% 0px' })
    for (const { id } of SECTIONS) {
      const element = document.getElementById(id)
      if (element) observer.observe(element)
    }
    return () => observer.disconnect()
  }, [])

  async function changeAppearance(mode: AppearanceMode): Promise<void> {
    if (mode === appearance) return
    setAppearanceSaving(true)
    setAppearanceError(null)
    try {
      await window.dayplan.setAppearance(mode)
      onAppearanceChange(mode)
    } catch (caught) {
      setAppearanceError(errorMessage(caught, 'Appearance could not be saved.'))
    } finally {
      setAppearanceSaving(false)
    }
  }

  async function testNotification(): Promise<void> {
    setNotificationTesting(true)
    setNotificationStatus(null)
    setNotificationError(null)
    try {
      await window.dayplan.testNotification()
      setNotificationStatus('Notification sent.')
    } catch (caught) {
      setNotificationError(errorMessage(caught, 'The test notification could not be shown.'))
    } finally {
      setNotificationTesting(false)
    }
  }

  async function changeMcpEnabled(enabled: boolean): Promise<void> {
    setMcpSaving(true)
    setMcpError(null)
    try {
      const nextStatus = await window.dayplan.setMcpHttpEnabled(enabled)
      setMcpStatus(nextStatus)
      setMcpError(nextStatus.error)
    } catch (caught) {
      setMcpError(errorMessage(caught, 'The MCP server setting could not be changed.'))
    } finally {
      setMcpSaving(false)
    }
  }

  async function save(): Promise<void> {
    setSaving(true); setError(null); setStatus(null)
    try { await window.dayplan.saveTodoistToken(token); setToken(''); setStatus('Token saved.'); onSaved() }
    catch (caught) { setError(errorMessage(caught, 'The token could not be saved.')) }
    finally { setSaving(false) }
  }

  async function testConnection(): Promise<void> {
    setTesting(true); setError(null); setStatus(null)
    try { await window.dayplan.testTodoistConnection(); setStatus('Connected to Todoist.') }
    catch (caught) { setError(errorMessage(caught, 'Could not connect to Todoist.')) }
    finally { setTesting(false) }
  }

  async function removeToken(): Promise<void> {
    const accepted = await confirm({ title: 'Remove Todoist token?', description: `“${activeWorkspace.name}” will stop syncing until you add a token again.`, confirmLabel: 'Remove token', destructive: true })
    if (!accepted) return
    setError(null); setStatus(null)
    try {
      await window.dayplan.removeTodoistToken()
      setStatus('Token removed.')
      onRemoved()
    } catch (caught) {
      setError(errorMessage(caught, 'The token could not be removed.'))
    }
  }

  async function saveProfile(): Promise<void> {
    setProfileSaving(true)
    setProfileError(null)
    try {
      await onOwnerNameSave(ownerNameDraft)
      setProfileSaved(true)
      window.setTimeout(() => setProfileSaved(false), 1600)
    } catch (caught) {
      setProfileError(errorMessage(caught, 'Your profile could not be saved.'))
    } finally {
      setProfileSaving(false)
    }
  }

  async function renameWorkspace(): Promise<void> {
    setWorkspaceSaving(true)
    setWorkspaceError(null)
    try {
      await onWorkspaceRename(workspaceNameDraft)
    } catch (caught) {
      setWorkspaceError(errorMessage(caught, 'The workspace could not be renamed.'))
    } finally {
      setWorkspaceSaving(false)
    }
  }

  async function archiveWorkspace(): Promise<void> {
    const accepted = await confirm({ title: `Archive “${activeWorkspace.name}”?`, description: 'Local focus history stays saved. Tasks in Todoist are not deleted.', confirmLabel: 'Archive' })
    if (!accepted) return
    setWorkspaceSaving(true)
    setWorkspaceError(null)
    try {
      await onWorkspaceArchive()
      const allWorkspaces = await window.dayplan.listWorkspaces(true)
      setArchivedWorkspaces(allWorkspaces.filter((workspace) => workspace.archivedAt !== null))
    } catch (caught) {
      setWorkspaceError(errorMessage(caught, 'The workspace could not be archived.'))
    } finally {
      setWorkspaceSaving(false)
    }
  }

  async function restoreWorkspace(workspace: WorkspaceSummary): Promise<void> {
    setWorkspaceSaving(true)
    setWorkspaceError(null)
    try {
      await onWorkspaceRestore(workspace.id)
      setArchivedWorkspaces((items) => items.filter((item) => item.id !== workspace.id))
    } catch (caught) {
      setWorkspaceError(errorMessage(caught, 'The workspace could not be restored.'))
    } finally {
      setWorkspaceSaving(false)
    }
  }

  return <div className="animate-rise">
    <PageHeader title="Settings" />
    <div className="grid items-start gap-6 lg:grid-cols-[180px_minmax(0,720px)]">
      <nav aria-label="Settings sections" className="flex gap-1 overflow-x-auto lg:sticky lg:top-6 lg:flex-col">
        {SECTIONS.map(({ id, label, icon: Icon }) => <a key={id} href={`#${id}`} aria-current={activeSection === id ? 'true' : undefined} className={cn('flex h-8 shrink-0 items-center gap-2 rounded-lg px-2.5 text-[13px] font-medium transition-colors', activeSection === id ? 'bg-card text-foreground shadow-card ring-1 ring-border' : 'text-muted-foreground hover:bg-accent hover:text-foreground')}><Icon size={14} />{label}</a>)}
      </nav>

      <div className="grid min-w-0 gap-4">
        <SettingsSection id="settings-todoist" title="Todoist" description={`Connection for ${activeWorkspace.name}`} badge={<StatusPill on={configured} onLabel="Connected" offLabel="Not connected" />}>
          <SettingsRow label="API token" description="Todoist → Settings → Integrations → Developer. Stored in this workspace’s local database." stacked>
            <form className="flex flex-col gap-2 sm:flex-row" onSubmit={(event) => { event.preventDefault(); if (token.trim()) void save() }}>
              <Input id="todoist-token" aria-label="Todoist API token" type="password" autoComplete="off" placeholder={configured ? 'Paste a new token to replace it' : 'Paste your API token'} value={token} onChange={(event) => setToken(event.target.value)} />
              <Button type="submit" disabled={saving || !token.trim()}>{saving && <LoaderCircle size={14} className="animate-spin" />}{configured ? 'Replace' : 'Save'}</Button>
            </form>
          </SettingsRow>
          <div className="flex flex-wrap items-center gap-2 px-5 py-3">
            <Button size="sm" variant="outline" disabled={!configured || testing} onClick={() => void testConnection()}>{testing ? <LoaderCircle size={13} className="animate-spin" /> : <ShieldCheck size={13} />}Test connection</Button>
            {configured && <Button size="sm" variant="ghost" className="hover:bg-destructive-soft hover:text-destructive" onClick={() => void removeToken()}><LogOut size={13} />Remove</Button>}
          </div>
          {(status || error) && <div className="px-5 pb-4"><Notice tone={error ? 'error' : 'success'}>{error ?? status}</Notice></div>}
        </SettingsSection>

        <SettingsSection id="settings-profile" title="Profile" description="Shared by every workspace on this device">
          <SettingsRow label="Name">
            <form className="flex w-full gap-2 sm:w-auto" onSubmit={(event) => { event.preventDefault(); void saveProfile() }}>
              <Input aria-label="Owner name" maxLength={80} value={ownerNameDraft} onChange={(event) => setOwnerNameDraft(event.target.value)} placeholder="Your name" className="sm:w-56" />
              <Button type="submit" variant="outline" disabled={profileSaving || !ownerNameDraft.trim() || ownerNameDraft.trim() === ownerName}>{profileSaving ? <LoaderCircle size={14} className="animate-spin" /> : profileSaved ? <Check size={14} className="text-success" /> : null}{profileSaved ? 'Saved' : 'Save'}</Button>
            </form>
          </SettingsRow>
          {profileError && <div className="px-5 pb-4"><Notice tone="error">{profileError}</Notice></div>}
        </SettingsSection>

        <SettingsSection id="settings-workspaces" title="Workspaces" description="Each has its own Todoist connection and focus history" action={<Button size="sm" variant="outline" onClick={onCreateWorkspace}><Plus size={13} />New</Button>}>
          <SettingsRow label="Current workspace">
            <form className="flex w-full gap-2 sm:w-auto" onSubmit={(event) => { event.preventDefault(); if (workspaceNameDraft.trim()) void renameWorkspace() }}>
              <Input aria-label="Workspace name" maxLength={80} value={workspaceNameDraft} onChange={(event) => setWorkspaceNameDraft(event.target.value)} className="sm:w-56" />
              <Button type="submit" variant="outline" disabled={workspaceSaving || !workspaceNameDraft.trim() || workspaceNameDraft.trim() === activeWorkspace.name}>{workspaceSaving && <LoaderCircle size={14} className="animate-spin" />}Rename</Button>
            </form>
          </SettingsRow>
          <SettingsRow label="Archive" description={workspaces.length <= 1 ? 'Create another workspace first.' : 'Keeps local history. Never deletes Todoist tasks.'}>
            <Button variant="outline" disabled={workspaceSaving || workspaces.length <= 1} onClick={() => void archiveWorkspace()}>Archive workspace</Button>
          </SettingsRow>
          {archivedWorkspaces.length > 0 && <div className="px-5 py-3">
            <div className="mb-2 text-xs font-medium text-muted-foreground">Archived</div>
            <ul className="divide-y divide-border rounded-xl border border-border">{archivedWorkspaces.map((workspace) => <li key={workspace.id} className="flex items-center justify-between gap-3 px-3 py-2"><span className="truncate text-[13px]">{workspace.name}</span><Button size="sm" variant="ghost" disabled={workspaceSaving} onClick={() => void restoreWorkspace(workspace)}>Restore</Button></li>)}</ul>
          </div>}
          {workspaceError && <div className="px-5 pb-4"><Notice tone="error">{workspaceError}</Notice></div>}
        </SettingsSection>

        <SettingsSection id="settings-appearance" title="Appearance">
          <div className="grid grid-cols-3 gap-3 p-5 max-[560px]:grid-cols-1" role="group" aria-label="Appearance mode">
            {([
              { mode: 'system', label: 'System', icon: Monitor },
              { mode: 'light', label: 'Light', icon: Sun },
              { mode: 'dark', label: 'Dark', icon: Moon },
            ] as const).map(({ mode, label, icon: Icon }) => {
              const selected = appearance === mode
              return <button key={mode} type="button" aria-pressed={selected} disabled={appearanceSaving} onClick={() => void changeAppearance(mode)} className={cn('group rounded-xl border p-1.5 text-left transition-[border-color,box-shadow,transform] duration-200 active:scale-[0.98] disabled:cursor-wait', selected ? 'border-primary ring-[3px] ring-ring' : 'border-border hover:border-border-strong')}>
                <ThemePreview mode={mode} />
                <span className="flex items-center gap-1.5 px-1.5 pb-1 pt-2 text-xs font-medium"><Icon size={13} className="text-muted-foreground" />{label}{selected && <Check size={13} className="ml-auto text-primary [animation:check-pop_0.3s_var(--ease-spring)]" />}</span>
              </button>
            })}
          </div>
          {appearanceError && <div className="px-5 pb-4"><Notice tone="error">{appearanceError}</Notice></div>}
        </SettingsSection>

        <SettingsSection id="settings-notifications" title="Notifications">
          <SettingsRow label="Timer alerts" description="A notification and sound when a focus or break timer ends.">
            <Button variant="outline" disabled={notificationTesting} onClick={() => void testNotification()}>{notificationTesting ? <LoaderCircle size={14} className="animate-spin" /> : <Bell size={14} />}Send test</Button>
          </SettingsRow>
          {(notificationStatus || notificationError) && <div className="px-5 pb-4"><Notice tone={notificationError ? 'error' : 'success'}>{notificationError ?? notificationStatus}</Notice></div>}
        </SettingsSection>

        <SupabaseSyncCard />

        <SettingsSection id="settings-mcp" title="Local MCP server" description="Streamable HTTP for AI clients while Dayplan is open" badge={<StatusPill on={Boolean(mcpStatus?.running)} onLabel="Running" offLabel={mcpLoading ? 'Checking…' : mcpStatus?.enabled ? 'Unavailable' : 'Off'} />}>
          <SettingsRow label="Enable local access" description="Starts with Dayplan when on.">
            <Switch label="Enable local MCP server" checked={mcpStatus?.enabled ?? false} disabled={mcpLoading || mcpSaving || !mcpStatus} onCheckedChange={(enabled) => void changeMcpEnabled(enabled)} />
          </SettingsRow>
          <SettingsRow label="Use with an AI agent" description="Paste this prompt into Claude Code or another local agent, then add your request.">
            <CopyButton variant="default" label="Copy prompt" text={agentPrompt(mcpStatus?.url ?? undefined)} onError={() => setMcpError('The prompt could not be copied. It is also in AI_AGENT_GUIDE.md.')} />
          </SettingsRow>
          <SettingsRow label="Endpoint" stacked>
            <div className="flex items-center gap-2 rounded-[10px] border border-border bg-muted/50 py-1 pl-3 pr-1">
              <code className="min-w-0 flex-1 select-all truncate font-mono text-xs text-muted-foreground">{mcpStatus?.url ?? DEFAULT_MCP_URL}</code>
              <CopyButton text={mcpStatus?.url ?? DEFAULT_MCP_URL} disabled={!mcpStatus?.url} onError={() => setMcpError('The endpoint could not be copied. Select it and copy manually.')} />
            </div>
          </SettingsRow>
          <div className="px-5 py-3">
            <Notice tone="warning">The endpoint listens only on this computer and has no authentication. Other local apps can read and change your Todoist tasks, goals, and timer. Deleting a task requires confirmation in Dayplan because Todoist also deletes its subtasks.</Notice>
          </div>
          {mcpError && <div className="px-5 pb-4"><Notice tone="error">{mcpError}</Notice></div>}
        </SettingsSection>
      </div>
    </div>
  </div>
}

function ThemePreview({ mode }: { mode: AppearanceMode }) {
  const half = (dark: boolean) => <div className={cn('flex h-full flex-1 gap-1 p-1.5', dark ? 'bg-[#0e1011]' : 'bg-[#f6f6f3]')}>
    <div className={cn('w-3 rounded-sm', dark ? 'bg-[#1c1f21]' : 'bg-[#e7e7e2]')} />
    <div className="flex flex-1 flex-col gap-1">
      <div className={cn('h-2 w-2/3 rounded-sm', dark ? 'bg-[#2b2f31]' : 'bg-[#dcdcd6]')} />
      <div className={cn('flex-1 rounded-sm', dark ? 'bg-[#16191a]' : 'bg-white')}><div className="m-1 h-1.5 w-1/2 rounded-full bg-[#16876f]" /></div>
    </div>
  </div>
  return <div className="flex h-16 overflow-hidden rounded-lg border border-border">
    {mode === 'system' ? <>{half(false)}{half(true)}</> : half(mode === 'dark')}
  </div>
}
