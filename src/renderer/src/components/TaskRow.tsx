import { useState } from 'react'
import { Check, Circle, Flag, FolderKanban, GripVertical, Pencil, RotateCcw, Trash2 } from 'lucide-react'
import type { TodoistTask } from '../../../shared/domain'
import { Badge } from './ui/badge'
import { Button } from './ui/button'

interface TaskRowProps {
  task: TodoistTask
  projectName?: string
  onComplete: (task: TodoistTask) => Promise<void>
  onReopen: (task: TodoistTask) => Promise<void>
  onEdit: (task: TodoistTask) => void
  onDelete: (task: TodoistTask) => Promise<void>
  reorderable?: boolean
  dragHandleRef?: React.Ref<HTMLButtonElement>
  dragHandleAttributes?: React.ButtonHTMLAttributes<HTMLButtonElement>
  dragHandleListeners?: React.DOMAttributes<HTMLButtonElement>
}

const priorityStyle: Record<number, { label: string; className: string }> = {
  4: { label: 'P1 Urgent', className: 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900 dark:bg-rose-950/35 dark:text-rose-300' },
  3: { label: 'P2 High', className: 'border-orange-200 bg-orange-50 text-orange-700 dark:border-orange-900 dark:bg-orange-950/35 dark:text-orange-300' },
  2: { label: 'P3 Medium', className: 'border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-900 dark:bg-sky-950/35 dark:text-sky-300' },
  1: { label: 'P4 Normal', className: 'border-border bg-muted/55 text-muted-foreground' },
}

export function TaskRow({ task, projectName, onComplete, onReopen, onEdit, onDelete, reorderable = false, dragHandleRef, dragHandleAttributes, dragHandleListeners }: TaskRowProps) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const overdue = Boolean(task.due?.date && task.due.date < localDateKey() && !task.is_completed)

  async function run(action: () => Promise<void>): Promise<void> {
    setBusy(true)
    setError(null)
    try {
      await action()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The task could not be updated.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="group flex items-start gap-3 rounded-xl px-3 py-3.5 transition hover:bg-muted/45 focus-within:bg-muted/45">
      {reorderable && <div className="flex shrink-0 items-center text-muted-foreground">
        <button ref={dragHandleRef} type="button" aria-label={`Drag to reorder ${task.content}`} title="Drag to reorder" className="cursor-grab touch-none rounded p-1 hover:bg-muted active:cursor-grabbing" {...dragHandleAttributes} {...dragHandleListeners}><GripVertical size={16} /></button>
      </div>}
      <button
        type="button"
        disabled={busy}
        aria-label={task.is_completed ? `Reopen ${task.content}` : `Complete ${task.content}`}
        onClick={() => void run(() => (task.is_completed ? onReopen(task) : onComplete(task)))}
        className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition ${task.is_completed ? 'border-primary bg-primary text-primary-foreground' : 'border-slate-300 text-transparent hover:border-primary hover:text-primary dark:border-slate-600'}`}
      >
        {task.is_completed ? <Check size={12} strokeWidth={3} /> : <Circle size={6} fill="currentColor" />}
      </button>
      <div className="min-w-0 flex-1">
        <button type="button" className={`block max-w-full truncate text-left text-sm font-medium ${task.is_completed ? 'text-muted-foreground line-through' : 'text-foreground'}`} onClick={() => onEdit(task)}>{task.content}</button>
        {task.description && <p className="mt-1 line-clamp-1 text-xs text-muted-foreground">{task.description}</p>}
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {task.due?.date && (overdue || task.due.date !== localDateKey()) && <Badge className={`font-medium ${overdue ? 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-300' : ''}`}>{overdue ? 'Overdue · ' : ''}{formatTaskDate(task.due.date)}</Badge>}
          {priorityStyle[task.priority] && <Badge className={`gap-1 border font-medium ${priorityStyle[task.priority]!.className}`}><Flag size={11} fill="currentColor" />{priorityStyle[task.priority]!.label}</Badge>}
          {projectName && <Badge className="gap-1 bg-transparent text-muted-foreground"><FolderKanban size={11} />{projectName}</Badge>}
          {task.labels.slice(0, 3).map((label) => <Badge key={label} className="bg-transparent text-muted-foreground">{label}</Badge>)}
        </div>
        {error && <p role="alert" className="mt-2 text-xs text-destructive">{error}</p>}
      </div>
      <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition group-hover:opacity-100 focus-within:opacity-100">
        {task.is_completed ? <Button size="icon" variant="ghost" aria-label="Reopen task" disabled={busy} onClick={() => void run(() => onReopen(task))}><RotateCcw size={15} /></Button> : <Button size="icon" variant="ghost" aria-label="Edit task" onClick={() => onEdit(task)}><Pencil size={15} /></Button>}
        <Button size="icon" variant="ghost" className="hover:text-destructive" aria-label="Delete task" disabled={busy} onClick={() => void run(() => onDelete(task))}><Trash2 size={15} /></Button>
      </div>
    </div>
  )
}

function localDateKey(): string {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

function formatTaskDate(value: string): string {
  if (value === localDateKey()) return 'Today'
  const tomorrow = new Date()
  tomorrow.setDate(tomorrow.getDate() + 1)
  const tomorrowKey = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, '0')}-${String(tomorrow.getDate()).padStart(2, '0')}`
  if (value === tomorrowKey) return 'Tomorrow'
  const date = new Date(`${value}T12:00:00`)
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' }).format(date)
}
