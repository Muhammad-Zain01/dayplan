import { useEffect, useState } from 'react'
import { LoaderCircle, Settings2 } from 'lucide-react'
import type { FocusTimerPreferences } from '../../../shared/domain'
import { presets } from '@/modules/focus/ActivityDialog'
import { Input, Textarea } from './ui/input'
import { Button } from './ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader } from './ui/dialog'
import { Field, Notice } from './ui/field'
import { MinutesInput } from './MinutesInput'

export function FocusTimerSettingsDialog({
  open,
  onOpenChange,
  preferences,
  onSave,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  preferences: FocusTimerPreferences
  onSave: (preferences: FocusTimerPreferences) => Promise<void>
}) {
  const [focusMinutes, setFocusMinutes] = useState(String(preferences.focusMinutes))
  const [breakMinutes, setBreakMinutes] = useState(String(preferences.breakMinutes))
  const [options, setOptions] = useState(preferences)
  const [favorites, setFavorites] = useState('')
  const [saved, setSaved] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setOptions(preferences)
    setFavorites((preferences.favorites ?? presets).join(', '))
    setSaved(preferences.savedActivities?.join('\n') ?? '')
    setFocusMinutes(String(preferences.focusMinutes))
    setBreakMinutes(String(preferences.breakMinutes))
    setError(null)
  }, [open, preferences.focusMinutes, preferences.breakMinutes])

  async function save(): Promise<void> {
    setSaving(true)
    setError(null)
    try {
      if (options.startMode === 'default' && !options.defaultActivity?.trim()) throw new Error('Enter a default activity.')
      const values = [...new Set(favorites.split(',').map(Number))]
      if (values.length > 12 || values.some((n) => !Number.isInteger(n) || n < 1 || n > 240))
        throw new Error('Enter up to 12 durations from 1 to 240 minutes.')
      const labels = [
        ...new Set(
          saved
            .split('\n')
            .map((s) => s.trim())
            .filter(Boolean),
        ),
      ]
      if (labels.length > 30 || labels.some((s) => s.length > 200)) throw new Error('Save up to 30 activities of 200 characters each.')
      await onSave({ ...options, favorites: values, savedActivities: labels, focusMinutes: Number(focusMinutes), breakMinutes: Number(breakMinutes) })
      onOpenChange(false)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Timer settings could not be saved.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!saving) onOpenChange(nextOpen)
      }}
    >
      <DialogContent className="w-[min(92vw,400px)]">
        <DialogHeader icon={<Settings2 size={16} />} title="Timer defaults" />
        <form
          onSubmit={(event) => {
            event.preventDefault()
            void save()
          }}
        >
          <div className="grid gap-4 px-5 py-4">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Focus" htmlFor="timer-settings-focus" hint="1–240 min">
                <MinutesInput id="timer-settings-focus" min={1} max={240} value={focusMinutes} onChange={setFocusMinutes} />
              </Field>
              <Field label="Break" htmlFor="timer-settings-break" hint="1–120 min">
                <MinutesInput id="timer-settings-break" min={1} max={120} value={breakMinutes} onChange={setBreakMinutes} />
              </Field>
            </div>
            <Field label="Favorite minutes" htmlFor="favorites">
              <Input id="favorites" value={favorites} onChange={(e) => setFavorites(e.target.value)} />
            </Field>
            <Field label="When starting focus" htmlFor="start-mode">
              <select
                className="h-9 w-full rounded-lg border border-border bg-card px-2 text-sm"
                id="start-mode"
                value={options.startMode ?? 'ask'}
                onChange={(e) => {
                  const startMode = e.target.value
                  if (startMode === 'ask' || startMode === 'previous' || startMode === 'blank' || startMode === 'default')
                    setOptions({ ...options, startMode })
                }}
              >
                <option value="ask">Ask every time</option>
                <option value="previous">Reuse last named activity</option>
                <option value="blank">Leave blank</option>
                <option value="default">Use default activity</option>
              </select>
            </Field>
            <Field label="Default activity" htmlFor="default-label">
              <Input
                id="default-label"
                maxLength={200}
                required={options.startMode === 'default'}
                value={options.defaultActivity ?? ''}
                onChange={(e) => setOptions({ ...options, defaultActivity: e.target.value })}
              />
            </Field>
            <Field label="Saved activities" htmlFor="saved-labels" hint="One per line">
              <Textarea id="saved-labels" value={saved} onChange={(e) => setSaved(e.target.value)} />
            </Field>
            <Field label="Daily target in minutes" htmlFor="daily-target" hint="0 disables">
              <Input
                id="daily-target"
                type="number"
                min={0}
                max={1440}
                value={options.dailyTarget ?? 0}
                onChange={(e) => setOptions({ ...options, dailyTarget: Number(e.target.value) })}
              />
            </Field>
            {error && <Notice tone="error">{error}</Notice>}
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" disabled={saving} onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving && <LoaderCircle size={14} className="animate-spin" />}Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
