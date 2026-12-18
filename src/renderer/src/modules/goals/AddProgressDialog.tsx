import { useState, type FormEvent } from 'react'
import { ArrowRight, LoaderCircle, TrendingUp } from 'lucide-react'
import type { GoalWithProgress } from '../../../../shared/domain'
import { roundAmount } from '../../../../shared/goalProgress'
import { ProgressEntryDraftSchema } from '../../../../shared/goalSchemas'
import { localDateKey, periodLastDay } from '../../../../shared/period'
import { DatePicker } from '@/components/DatePicker'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader } from '@/components/ui/dialog'
import { Field, Notice } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { errorMessage } from '@/lib/errors'
import { formatAmount, parseAmount } from './goalText'

export function AddProgressDialog({ goal, onClose }: { goal: GoalWithProgress | null; onClose: () => void }) {
  return <Dialog open={goal !== null} onOpenChange={(open) => { if (!open) onClose() }}>
    <DialogContent className="w-[min(92vw,400px)]">{goal && <AddProgressForm key={goal.id} goal={goal} onClose={onClose} />}</DialogContent>
  </Dialog>
}

function AddProgressForm({ goal, onClose }: { goal: GoalWithProgress; onClose: () => void }) {
  const today = localDateKey(new Date())
  const lastDay = periodLastDay(goal.periodType, goal.periodStart)
  const [amount, setAmount] = useState('')
  const [recordedOn, setRecordedOn] = useState(today < lastDay ? today : lastDay)
  const [note, setNote] = useState('')
  const [submitted, setSubmitted] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const entry = { amount: parseAmount(amount), recordedOn, note: note.trim() || null }
  const validation = ProgressEntryDraftSchema.safeParse(entry)
  const issue = submitted && !validation.success ? validation.error.issues[0]?.message : undefined
  const newTotal = validation.success ? roundAmount(goal.progress.value + entry.amount) : goal.progress.value

  async function save(event: FormEvent): Promise<void> {
    event.preventDefault()
    setSubmitted(true)
    setError(null)
    if (!validation.success || saving) return
    setSaving(true)
    try {
      await window.dayplan.addGoalProgress(goal.id, entry)
      onClose()
    } catch (caught) {
      setError(errorMessage(caught, 'The progress could not be saved.'))
    } finally {
      setSaving(false)
    }
  }

  return <>
    <DialogHeader icon={<TrendingUp size={17} />} title="Add progress" description={goal.title} />
    <form noValidate onSubmit={(event) => void save(event)}>
      <div className="grid gap-4 px-5 py-4">
        <div className="grid grid-cols-2 gap-3">
          <Field label={`Amount (${goal.unit})`} htmlFor="progress-amount"><Input id="progress-amount" autoFocus inputMode="decimal" placeholder="1" value={amount} aria-invalid={Boolean(issue)} onChange={(event) => setAmount(event.target.value)} className="tabular" /></Field>
          <Field label="Date"><DatePicker label="Choose progress date" value={recordedOn} onChange={setRecordedOn} showShortcuts={false} clearable={false} /></Field>
        </div>
        <Field label="Note (optional)" htmlFor="progress-note"><Input id="progress-note" maxLength={280} value={note} onChange={(event) => setNote(event.target.value)} /></Field>
        <div className="flex items-center justify-between rounded-[10px] bg-muted px-3 py-2 text-xs" aria-live="polite">
          <span className="text-muted-foreground">New total</span>
          <span className="flex items-center gap-1.5 font-medium tabular-nums">{formatAmount(goal.progress.value)}<ArrowRight size={12} className="text-muted-foreground" aria-label="to" /><span className={newTotal >= goal.targetValue ? 'text-success' : ''}>{formatAmount(newTotal)} / {formatAmount(goal.targetValue)} {goal.unit}</span></span>
        </div>
        {(issue || error) && <Notice tone="error">{error ?? issue}</Notice>}
      </div>
      <DialogFooter>
        <Button type="button" variant="ghost" disabled={saving} onClick={onClose}>Cancel</Button>
        <Button type="submit" disabled={saving}>{saving && <LoaderCircle size={14} className="animate-spin" />}Add progress</Button>
      </DialogFooter>
    </form>
  </>
}
