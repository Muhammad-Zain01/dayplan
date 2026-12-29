import { useState } from 'react'
import { FolderPlus, LoaderCircle, ShieldCheck } from 'lucide-react'
import type { FocusTimerPreferences, WorkspaceSummary } from '../../../shared/domain'
import { Button } from './ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader } from './ui/dialog'
import { Field, Notice } from './ui/field'
import { Input } from './ui/input'
import { MinutesInput } from './MinutesInput'

export function WorkspaceCreateDialog({ open, onOpenChange, onCreated }: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onCreated: (workspace: WorkspaceSummary) => void
}) {
  const [name, setName] = useState('')
  const [token, setToken] = useState('')
  const [focusMinutes, setFocusMinutes] = useState('30')
  const [breakMinutes, setBreakMinutes] = useState('5')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  function reset(): void {
    setName('')
    setToken('')
    setFocusMinutes('30')
    setBreakMinutes('5')
    setError(null)
  }

  async function create(connect: boolean): Promise<void> {
    setBusy(true)
    setError(null)
    let createdWorkspace: WorkspaceSummary | null = null
    try {
      const normalizedName = name.trim()
      if (!normalizedName || normalizedName.length > 80) throw new Error('Workspace name must be 1 to 80 characters.')
      const focus = Number(focusMinutes)
      const rest = Number(breakMinutes)
      if (!Number.isInteger(focus) || focus < 1 || focus > 240 || !Number.isInteger(rest) || rest < 1 || rest > 120) {
        throw new Error('Focus time must be 1–240 minutes and break time 1–120 minutes.')
      }
      if (connect && token.trim()) await window.dayplan.testTodoistConnection(token.trim())

      const workspace = await window.dayplan.createWorkspace(normalizedName)
      createdWorkspace = workspace
      if (connect && token.trim()) await window.dayplan.saveTodoistToken(token.trim())
      const preferences: FocusTimerPreferences = { focusMinutes: focus, breakMinutes: rest }
      await window.dayplan.setFocusTimerPreferences(preferences)
      await window.dayplan.completeWorkspaceSetup(workspace.id)
      onCreated({ ...workspace, todoistConfigured: connect && Boolean(token.trim()) })
      onOpenChange(false)
      reset()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The workspace could not be created.')
      if (createdWorkspace) {
        try {
          await onCreated(createdWorkspace)
        } catch (reloadError) {
          setError(`${caught instanceof Error ? caught.message : 'Workspace setup was incomplete.'} ${reloadError instanceof Error ? reloadError.message : 'The new workspace could not be reloaded.'}`)
        }
      }
    } finally {
      setBusy(false)
    }
  }

  return <Dialog open={open} onOpenChange={(nextOpen) => { if (!busy) onOpenChange(nextOpen); if (!nextOpen) reset() }}>
    <DialogContent className="w-[min(94vw,480px)]">
      <DialogHeader icon={<FolderPlus size={16} />} title="New workspace" description="Separate Todoist connection and focus history." />
      <div className="grid gap-4 px-5 py-4">
        <Field label="Name" htmlFor="workspace-create-name"><Input id="workspace-create-name" autoFocus maxLength={80} value={name} onChange={(event) => setName(event.target.value)} placeholder="Studio, Personal…" /></Field>
        <Field label="Todoist API token" htmlFor="workspace-create-token" hint="Optional. Reusing a token shows the same Todoist tasks in both workspaces.">
          <Input id="workspace-create-token" type="password" autoComplete="off" value={token} onChange={(event) => setToken(event.target.value)} placeholder="Paste token" />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Focus" htmlFor="workspace-create-focus"><MinutesInput id="workspace-create-focus" min={1} max={240} value={focusMinutes} onChange={setFocusMinutes} /></Field>
          <Field label="Break" htmlFor="workspace-create-break"><MinutesInput id="workspace-create-break" min={1} max={120} value={breakMinutes} onChange={setBreakMinutes} /></Field>
        </div>
        {error && <Notice tone="error">{error}</Notice>}
      </div>
      <DialogFooter>
        <Button variant="ghost" disabled={busy} onClick={() => void create(false)}>Create without Todoist</Button>
        <Button disabled={busy || !name.trim() || !token.trim()} onClick={() => void create(true)}>{busy ? <LoaderCircle size={14} className="animate-spin" /> : <ShieldCheck size={14} />}{busy ? 'Checking…' : 'Test and create'}</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
}
