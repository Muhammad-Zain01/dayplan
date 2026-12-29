import { useActivities } from '@/modules/focus/ActivityDialog'
import { useState } from 'react'
import { CalendarDays, GripVertical, Hash, Pencil, RotateCcw, Tag, Timer, Trash2 } from 'lucide-react'
import type { TodoistTask } from '../../../shared/domain'
import { formatRelativeDay, todayKey } from '@/lib/format'
import { cn } from '@/lib/utils'
import { Button } from './ui/button'

interface TaskRowProps {
  task: TodoistTask
  projectName?: string | undefined
  onComplete: (task: TodoistTask) => Promise<void>
  onReopen: (task: TodoistTask) => Promise<void>
  onEdit: (task: TodoistTask) => void
  onDelete: (task: TodoistTask) => Promise<void>
  reorderable?: boolean
  dragHandleRef?: React.Ref<HTMLButtonElement>
  dragHandleAttributes?: React.ButtonHTMLAttributes<HTMLButtonElement>
  dragHandleListeners?: React.DOMAttributes<HTMLButtonElement> | undefined
}

const priorityTone: Record<number, { ring: string; fill: string; text: string; label: string }> = {
  4: { ring: 'border-priority-1', fill: 'bg-priority-1/12', text: 'text-priority-1', label: 'P1' },
  3: { ring: 'border-priority-2', fill: 'bg-priority-2/12', text: 'text-priority-2', label: 'P2' },
  2: { ring: 'border-priority-3', fill: 'bg-priority-3/12', text: 'text-priority-3', label: 'P3' },
  1: { ring: 'border-border-strong', fill: '', text: 'text-muted-foreground', label: 'P4' },
}

export function TaskRow({ task, projectName, onComplete, onReopen, onEdit, onDelete, reorderable = false, dragHandleRef, dragHandleAttributes, dragHandleListeners }: TaskRowProps) {
  const openActivity = useActivities()
  const [busy, setBusy] = useState(false)
  const [completing, setCompleting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const today = todayKey()
  const overdue = Boolean(task.due?.date && task.due.date < today && !task.is_completed)
  const done = Boolean(task.is_completed) || completing
  const tone = priorityTone[task.priority] ?? priorityTone[1]!

  async function run(action: () => Promise<void>, optimisticComplete = false): Promise<void> {
    setBusy(true)
    setError(null)
    if (optimisticComplete) setCompleting(true)
    try {
      await action()
    } catch (caught) {
      setCompleting(false)
      setError(caught instanceof Error ? caught.message : 'The task could not be updated.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className={cn('group relative flex items-start gap-2.5 rounded-xl px-2.5 py-2.5 transition-[background-color,opacity] duration-300 hover:bg-accent focus-within:bg-accent', completing && 'opacity-60')}>
      {reorderable && <button ref={dragHandleRef} type="button" aria-label={`Drag to reorder ${task.content}`} title="Drag to reorder" className="absolute -left-4 top-3 cursor-grab touch-none rounded p-0.5 text-subtle-foreground opacity-0 transition-opacity hover:text-foreground group-hover:opacity-100 focus-visible:opacity-100 active:cursor-grabbing" {...dragHandleAttributes} {...dragHandleListeners}><GripVertical size={14} /></button>}
      <button
        type="button"
        disabled={busy}
        aria-label={task.is_completed ? `Reopen ${task.content}` : `Complete ${task.content}`}
        onClick={() => void (task.is_completed ? run(() => onReopen(task)) : run(() => onComplete(task), true))}
        className={cn(
          'relative mt-[1px] flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border-[1.5px] transition-[background-color,border-color,transform] duration-200 active:scale-90',
          done ? 'border-primary bg-primary text-primary-foreground' : cn(tone.ring, tone.fill, tone.text, 'hover:scale-110'),
        )}
      >
        {done
          ? <svg viewBox="0 0 16 16" className="h-3 w-3 [animation:check-pop_0.35s_var(--ease-spring)]" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" strokeDasharray="24" className="[animation:check-draw_0.3s_ease-out_both]" /></svg>
          : <svg viewBox="0 0 16 16" className="h-2.5 w-2.5 opacity-0 transition-opacity group-hover:opacity-60" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>}
        {completing && <span aria-hidden="true" className="absolute inset-0 rounded-full bg-primary [animation:ripple_0.6s_ease-out_forwards]" />}
      </button>
      <div className="min-w-0 flex-1">
        <button type="button" className={cn('block max-w-full truncate text-left text-[13.5px] leading-5 transition-colors', done ? 'text-muted-foreground line-through decoration-muted-foreground/60' : 'text-foreground')} onClick={() => onEdit(task)}>{task.content}</button>
        {task.description && <p className="mt-0.5 line-clamp-1 text-xs text-muted-foreground">{task.description}</p>}
        {(task.due?.date || projectName || task.labels.length > 0) && <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-muted-foreground">
          {task.due?.date && <span className={cn('inline-flex items-center gap-1', overdue && 'font-medium text-destructive', task.due.date === today && !done && 'font-medium text-primary')}><CalendarDays size={12} />{formatRelativeDay(task.due.date, today)}</span>}
          {task.priority > 1 && <span className={cn('inline-flex items-center gap-1 font-medium', tone.text)}><span className="h-1.5 w-1.5 rounded-full bg-current" />{tone.label}</span>}
          {projectName && <span className="inline-flex min-w-0 items-center gap-0.5"><Hash size={11} /><span className="truncate">{projectName}</span></span>}
          {task.labels.slice(0, 3).map((label) => <span key={label} className="inline-flex items-center gap-1"><Tag size={11} />{label}</span>)}
        </div>}
        {error && <p role="alert" className="animate-rise mt-1.5 text-xs text-destructive">{error}</p>}
      </div>
      <div className="flex shrink-0 translate-x-1 items-center gap-0.5 opacity-0 transition-[opacity,transform] duration-150 group-hover:translate-x-0 group-hover:opacity-100 focus-within:translate-x-0 focus-within:opacity-100">
        {!done && <Button size="icon" variant="ghost" className="h-7 w-7" title="Focus on task" aria-label="Focus on task" onClick={() => openActivity({ activity: task.content.replace(/\s+/g, ' ').slice(0, 200), taskId: task.id, prompt: true, navigate: true })}><Timer size={14}/></Button>}
        {task.is_completed
          ? <Button size="icon" variant="ghost" className="h-7 w-7" aria-label="Reopen task" title="Reopen" disabled={busy} onClick={() => void run(() => onReopen(task))}><RotateCcw size={14} /></Button>
          : <Button size="icon" variant="ghost" className="h-7 w-7" aria-label="Edit task" title="Edit" onClick={() => onEdit(task)}><Pencil size={14} /></Button>}
        <Button size="icon" variant="ghost" className="h-7 w-7 hover:bg-destructive-soft hover:text-destructive" aria-label="Delete task" title="Delete" disabled={busy} onClick={() => void run(() => onDelete(task))}><Trash2 size={14} /></Button>
      </div>
    </div>
  )
}
