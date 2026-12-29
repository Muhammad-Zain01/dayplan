import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { X } from 'lucide-react'
import type { ActivityInfo, FocusTimerPreferences } from '../../../../shared/domain'
import { activityChoices, removeActivityChoice, restoreActivityChoice } from '../../../../shared/activityChoices'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Notice } from '@/components/ui/field'
import { MinutesInput } from '@/components/MinutesInput'
import { errorMessage } from '@/lib/errors'

type Request = ActivityInfo & { minutes?: number; sessionId?: string; prompt?: boolean; navigate?: boolean }
const Activities = createContext<(request: Request) => void>(() => undefined)
export const useActivities = () => useContext(Activities)
export const presets = [5, 10, 15, 20, 25, 30, 45, 60, 90, 120]

/** Sent after the dialog saves timer preferences, so open pages don't write back an older copy. */
export const PREFERENCES_CHANGED = 'dayplan:timer-preferences-changed'

export const FocusWorkspace = createContext<string | null>(null)
export function ActivityProvider({ children, workspaceId }: { children: ReactNode; workspaceId: string | null }) {
  const [request, setRequest] = useState<Request | null>(null)
  useEffect(() => window.dayplan.onTrayFocus((minutes) => setRequest((current) => current ?? { minutes, navigate: true })), [])
  return (
    <FocusWorkspace.Provider value={workspaceId}>
      <Activities.Provider value={setRequest}>
        {children}
        {request && <ActivityDialog request={request} close={() => setRequest(null)} />}
      </Activities.Provider>
    </FocusWorkspace.Provider>
  )
}

function ActivityDialog({ request, close }: { request: Request; close: () => void }) {
  const [prefs, setPrefs] = useState<FocusTimerPreferences>()
  const [recent, setRecent] = useState<string[]>([])
  const [label, setLabel] = useState(request.activity ?? '')
  const [query, setQuery] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const [minutes, setMinutes] = useState(String(request.minutes ?? 30))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [rename, setRename] = useState(false)
  const editing = Boolean(request.sessionId)

  async function savePreferences(next: FocusTimerPreferences): Promise<void> {
    setPrefs(await window.dayplan.setFocusTimerPreferences(next))
    window.dispatchEvent(new Event(PREFERENCES_CHANGED))
  }

  async function removeChoice(name: string): Promise<void> {
    if (!prefs || busy) return
    setBusy(true)
    setError('')
    try {
      await savePreferences(removeActivityChoice(prefs, name))
      input.current?.focus()
    } catch (e) {
      setError(errorMessage(e, 'Could not remove this activity.'))
    } finally {
      setBusy(false)
    }
  }

  async function submit(activity: string, duration: number, settings: FocusTimerPreferences) {
    setBusy(true)
    try {
      if (!editing && (!Number.isInteger(duration) || duration < 1 || duration > 240))
        throw new Error('Choose a duration from 1 to 240 whole minutes.')
      const restored = restoreActivityChoice(settings, activity)
      const next = editing || duration === settings.focusMinutes ? restored : { ...restored, focusMinutes: duration }
      if (next !== settings) await savePreferences(next)
      if (request.sessionId) {
        await window.dayplan.editActivity(request.sessionId, activity, rename)
      } else {
        await window.dayplan.startFocusTimer(duration, activity, request.taskId)
        if (request.navigate) window.dispatchEvent(new CustomEvent('dayplan:navigate', { detail: 'focus' }))
      }
      close()
    } catch (e) {
      setError(errorMessage(e, 'Could not save this activity.'))
      setBusy(false)
    }
  }

  useEffect(() => {
    let live = true
    void Promise.all([window.dayplan.getFocusTimerPreferences(), window.dayplan.recentActivities()])
      .then(([settings, labels]) => {
        if (!live) return
        setRecent(labels)
        setPrefs(settings)
        const duration = request.minutes ?? settings.focusMinutes
        setMinutes(String(duration))
        if (editing || request.prompt || !settings.startMode || settings.startMode === 'ask') return
        const name = settings.startMode === 'previous' ? labels[0] : settings.startMode === 'default' ? settings.defaultActivity : ''
        void submit(name ?? '', duration, settings)
      })
      .catch((e) => setError(errorMessage(e, 'Could not load activities.')))
    return () => {
      live = false
    }
  }, [request])

  const choices = prefs ? activityChoices(prefs, recent, query) : []
  if (!error && (!prefs || (!editing && !request.prompt && prefs.startMode && prefs.startMode !== 'ask'))) return null
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) close()
      }}
    >
      <DialogContent className="max-w-md">
        <DialogHeader
          title={editing ? 'Edit activity' : 'What are you working on?'}
          description={
            request.taskId
              ? 'Linked to a Todoist task. Changing this label leaves the task unchanged.'
              : 'Optional · Use the same name to group sessions in Analytics.'
          }
        />
        <form
          onSubmit={(event) => {
            event.preventDefault()
            if (prefs && !busy) void submit(label, Number(minutes), prefs)
          }}
        >
          <div className="grid gap-4 p-5">
            <Input
              ref={input}
              autoFocus
              aria-label="Activity"
              maxLength={200}
              value={label}
              placeholder="e.g. Development / Dashboard"
              onChange={(event) => {
                setLabel(event.target.value)
                setQuery(event.target.value)
              }}
            />
            {choices.length > 0 && (
              <div className="flex max-h-36 flex-wrap gap-1.5 overflow-auto">
                {choices.map((name) => (
                  <span key={name} className="flex max-w-full items-center rounded-full bg-secondary text-xs">
                    <button
                      type="button"
                      className="min-w-0 truncate rounded-full py-1.5 pl-3 pr-1 hover:text-primary"
                      onClick={() => {
                        setLabel(name)
                        setQuery('')
                      }}
                    >
                      {name === prefs?.defaultActivity ? 'Default · ' : ''}
                      {name}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      aria-label={`Remove ${name}`}
                      title="Remove tag"
                      className="mr-1 grid h-5 w-5 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-destructive-soft hover:text-destructive"
                      onClick={() => void removeChoice(name)}
                    >
                      <X size={12} />
                    </button>
                  </span>
                ))}
              </div>
            )}
            {!editing && (
              <div className="flex items-center justify-between text-sm">
                <label htmlFor="start-duration">Duration</label>
                <div className="w-40">
                  <MinutesInput id="start-duration" min={1} max={240} value={minutes} onChange={setMinutes} />
                </div>
              </div>
            )}
            {editing && request.activity && (
              <label className="flex items-start gap-2 text-xs">
                <input type="checkbox" checked={rename} onChange={(e) => setRename(e.target.checked)} />
                Rename all sessions with this exact label in this workspace. Using an existing name merges their analytics.
              </label>
            )}
            {error && <Notice tone="error">{error}</Notice>}
          </div>
          <DialogFooter>
            {!editing && (
              <Button variant="ghost" type="button" disabled={!prefs || busy} onClick={() => prefs && void submit('', Number(minutes), prefs)}>
                Start without label
              </Button>
            )}
            <Button type="submit" disabled={!prefs || busy || (rename && !label.trim())}>
              {editing ? 'Save activity' : 'Start focus'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
