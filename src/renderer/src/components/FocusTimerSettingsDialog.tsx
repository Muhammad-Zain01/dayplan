import { useEffect, useState } from 'react'
import { LoaderCircle, Settings2 } from 'lucide-react'
import type { FocusTimerPreferences } from '../../../shared/domain'
import { Button } from './ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader } from './ui/dialog'
import { Field, Notice } from './ui/field'
import { MinutesInput } from './MinutesInput'

export function FocusTimerSettingsDialog({ open, onOpenChange, preferences, onSave }: {
  open: boolean
  onOpenChange: (open: boolean) => void
  preferences: FocusTimerPreferences
  onSave: (preferences: FocusTimerPreferences) => Promise<void>
}) {
  const [focusMinutes, setFocusMinutes] = useState(String(preferences.focusMinutes))
  const [breakMinutes, setBreakMinutes] = useState(String(preferences.breakMinutes))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setFocusMinutes(String(preferences.focusMinutes))
    setBreakMinutes(String(preferences.breakMinutes))
    setError(null)
  }, [open, preferences.focusMinutes, preferences.breakMinutes])

  async function save(): Promise<void> {
    setSaving(true)
    setError(null)
    try {
      await onSave({ focusMinutes: Number(focusMinutes), breakMinutes: Number(breakMinutes) })
      onOpenChange(false)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Timer settings could not be saved.')
    } finally {
      setSaving(false)
    }
  }

  return <Dialog open={open} onOpenChange={(nextOpen) => { if (!saving) onOpenChange(nextOpen) }}>
    <DialogContent className="w-[min(92vw,400px)]">
      <DialogHeader icon={<Settings2 size={16} />} title="Timer defaults" />
      <form onSubmit={(event) => { event.preventDefault(); void save() }}>
        <div className="grid gap-4 px-5 py-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Focus" htmlFor="timer-settings-focus" hint="1–240 min"><MinutesInput id="timer-settings-focus" min={1} max={240} value={focusMinutes} onChange={setFocusMinutes} /></Field>
            <Field label="Break" htmlFor="timer-settings-break" hint="1–120 min"><MinutesInput id="timer-settings-break" min={1} max={120} value={breakMinutes} onChange={setBreakMinutes} /></Field>
          </div>
          {error && <Notice tone="error">{error}</Notice>}
        </div>
        <DialogFooter>
          <Button type="button" variant="ghost" disabled={saving} onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button type="submit" disabled={saving}>{saving && <LoaderCircle size={14} className="animate-spin" />}Save</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>
}
