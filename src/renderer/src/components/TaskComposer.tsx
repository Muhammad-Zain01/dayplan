import { useEffect, useState, type FormEvent, type KeyboardEvent } from 'react'
import { Check, LoaderCircle, Tag } from 'lucide-react'
import type { TaskDraft, TaskPatch, TodoistLabel, TodoistTask } from '../../../shared/domain'
import { todayKey } from '@/lib/format'
import { cn } from '@/lib/utils'
import { DatePicker } from './DatePicker'
import { PrioritySelect } from './PrioritySelect'
import { Button } from './ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from './ui/dialog'
import { Notice } from './ui/field'
import { Popover, PopoverContent, PopoverTrigger } from './ui/popover'

interface TaskComposerProps {
  open: boolean
  task?: TodoistTask | undefined
  onOpenChange: (open: boolean) => void
  onSave: (draft: TaskDraft | TaskPatch, taskId?: string) => Promise<void>
}

export function TaskComposer({ open, task, onOpenChange, onSave }: TaskComposerProps) {
  const [labels, setLabels] = useState<TodoistLabel[]>([])
  const [content, setContent] = useState('')
  const [description, setDescription] = useState('')
  const [dueDate, setDueDate] = useState('')
  const [priority, setPriority] = useState(1)
  const [selectedLabels, setSelectedLabels] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!open) return
    setContent(task?.content ?? '')
    setDescription(task?.description ?? '')
    setDueDate(task?.due?.date ?? (task ? '' : todayKey()))
    setPriority(task?.priority ?? 1)
    setSelectedLabels(task?.labels ?? [])
    setError(null)
    void window.dayplan.listLabels()
      .then(setLabels)
      .catch(() => setError('Labels could not load. You can still save the task.'))
  }, [open, task])

  async function submit(event?: FormEvent<HTMLFormElement>): Promise<void> {
    event?.preventDefault()
    if (!content.trim() || busy) return
    setError(null)
    setBusy(true)
    try {
      const common = {
        content: content.trim(),
        description: description.trim(),
        due_date: dueDate || null,
        priority,
        labels: selectedLabels,
      }
      if (task) await onSave(common satisfies TaskPatch, task.id)
      else await onSave(common satisfies TaskDraft)
      onOpenChange(false)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The task could not be saved.')
    } finally {
      setBusy(false)
    }
  }

  function submitOnShortcut(event: KeyboardEvent<HTMLFormElement>): void {
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
      event.preventDefault()
      void submit()
    }
  }

  function toggleLabel(name: string): void {
    setSelectedLabels((current) => current.includes(name) ? current.filter((label) => label !== name) : [...current, name])
  }

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!busy) onOpenChange(next) }}>
      <DialogContent className="top-[38%] w-[min(94vw,580px)]">
        <form onSubmit={(event) => void submit(event)} onKeyDown={submitOnShortcut}>
          <div className="px-5 pt-4">
            <DialogTitle className="text-xs font-medium text-muted-foreground">{task ? 'Edit task' : 'New task'}</DialogTitle>
            <DialogDescription className="sr-only">{task ? 'Update the task name, notes, due date, priority, and labels.' : 'Enter a task name and optional details.'}</DialogDescription>
            <input
              autoFocus
              required
              maxLength={500}
              aria-label="Task name"
              placeholder="Task name"
              value={content}
              onChange={(event) => setContent(event.target.value)}
              className="mt-2 w-full bg-transparent text-[18px] font-semibold tracking-[-0.02em] text-foreground outline-none placeholder:text-subtle-foreground"
            />
            <textarea
              maxLength={5000}
              rows={2}
              aria-label="Description"
              placeholder="Add notes…"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              className="mt-1 w-full resize-none bg-transparent text-[13px] leading-5 text-foreground outline-none placeholder:text-subtle-foreground [field-sizing:content] max-h-48"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5 px-5 pb-4 pt-2">
            <DatePicker variant="chip" side="bottom" value={dueDate} onChange={setDueDate} />
            <PrioritySelect value={priority} onChange={setPriority} variant="chip" disabled={busy} />
            {labels.length > 0 && <Popover>
              <PopoverTrigger asChild>
                <button type="button" className={cn('inline-flex h-7 items-center gap-1.5 rounded-lg border px-2 text-xs font-medium outline-none transition-colors hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring', selectedLabels.length ? 'border-primary/25 bg-primary-soft text-primary hover:bg-primary-soft' : 'border-border text-muted-foreground')}>
                  <Tag size={13} />{selectedLabels.length ? selectedLabels.length === 1 ? selectedLabels[0] : `${selectedLabels.length} labels` : 'Labels'}
                </button>
              </PopoverTrigger>
              <PopoverContent align="start" className="max-h-64 w-56 overflow-y-auto p-1">
                {labels.map((label) => {
                  const active = selectedLabels.includes(label.name)
                  return <button type="button" key={label.name} onClick={() => toggleLabel(label.name)} className="flex h-8 w-full items-center gap-2 rounded-lg px-2 text-left text-[13px] transition-colors hover:bg-accent">
                    <span className={cn('flex h-4 w-4 items-center justify-center rounded border transition-colors', active ? 'border-primary bg-primary text-primary-foreground' : 'border-border-strong')}>{active && <Check size={11} strokeWidth={3} />}</span>
                    <span className="truncate">{label.name}</span>
                  </button>
                })}
              </PopoverContent>
            </Popover>}
          </div>

          {error && <div className="px-5 pb-4"><Notice tone="error">{error}</Notice></div>}

          <DialogFooter className="justify-between">
            <span className="hidden text-[11px] text-subtle-foreground sm:inline"><kbd className="rounded border border-border bg-card px-1 font-sans">⌘</kbd> <kbd className="rounded border border-border bg-card px-1 font-sans">Enter</kbd> to save</span>
            <div className="flex gap-2">
              <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
              <Button type="submit" disabled={busy || !content.trim()}>{busy && <LoaderCircle size={14} className="animate-spin" />}{task ? 'Save changes' : 'Add task'}</Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
