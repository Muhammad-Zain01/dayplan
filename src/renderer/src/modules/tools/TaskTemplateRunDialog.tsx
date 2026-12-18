import { useState, type FormEvent } from 'react'
import { CalendarDays, LoaderCircle, Play } from 'lucide-react'
import type { TaskTemplate } from '../../../../shared/domain'
import { DatePicker } from '../../components/DatePicker'
import { Button } from '../../components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader } from '../../components/ui/dialog'
import { Notice } from '../../components/ui/field'

export function TaskTemplateRunDialog({ template, busy, error, onRun, onCancel }: {
  template: TaskTemplate
  busy: boolean
  error: string | null
  onRun: (dueDate: string) => Promise<void>
  onCancel: () => void
}) {
  const [dueDate, setDueDate] = useState('')
  const taskCount = `${template.tasks.length} ${template.tasks.length === 1 ? 'task' : 'tasks'}`

  function submit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault()
    if (!dueDate || busy) return
    void onRun(dueDate)
  }

  return <Dialog open onOpenChange={(open) => { if (!open && !busy) onCancel() }}>
    <DialogContent className="w-[min(94vw,440px)]" hideClose={busy}>
      <form onSubmit={submit}>
        <DialogHeader icon={<CalendarDays size={16} />} title="Add template to Todoist" description={`Choose a due date for ${taskCount} in “${template.name}”.`} />
        <div className="grid gap-4 px-5 py-4">
          <fieldset className="min-w-0 space-y-1.5" disabled={busy}>
            <legend className="mb-1.5 text-xs font-medium">Due date</legend>
            <DatePicker value={dueDate} onChange={setDueDate} side="bottom" />
            <p className="text-[11px] leading-4 text-muted-foreground">All tasks will be created in Todoist Inbox with this due date.</p>
          </fieldset>
          {error && <Notice tone="error">{error}</Notice>}
        </div>
        <DialogFooter>
          <Button type="button" variant="ghost" disabled={busy} onClick={onCancel}>Cancel</Button>
          <Button type="submit" disabled={busy || !dueDate}>{busy ? <LoaderCircle size={14} className="animate-spin" /> : <Play size={13} />}Add {taskCount}</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>
}
