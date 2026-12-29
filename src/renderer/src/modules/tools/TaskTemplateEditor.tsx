import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { LoaderCircle, Plus, X } from 'lucide-react'
import type { TaskTemplate, TaskTemplateDraft } from '../../../../shared/domain'
import { Button } from '../../components/ui/button'
import { Card } from '../../components/ui/card'
import { Field } from '../../components/ui/field'
import { Input } from '../../components/ui/input'
import { PrioritySelect } from '../../components/PrioritySelect'

interface TaskTitleRow {
  id: number
  title: string
  priority: number
}

export function TaskTemplateEditor({ template, busy, onSave, onCancel }: {
  template: TaskTemplate | null
  busy: boolean
  onSave: (draft: TaskTemplateDraft) => Promise<void>
  onCancel: () => void
}) {
  const [name, setName] = useState(template?.name ?? '')
  const [tasks, setTasks] = useState<TaskTitleRow[]>(() => (template?.tasks ?? [{ content: '', priority: 1 }]).map((task, id) => ({ id, title: task.content, priority: task.priority })))
  const nextId = useRef(tasks.length)
  const inputs = useRef(new Map<number, HTMLInputElement>())
  const pendingFocus = useRef<number | null>(null)

  useEffect(() => {
    if (pendingFocus.current === null) return
    inputs.current.get(pendingFocus.current)?.focus()
    pendingFocus.current = null
  }, [tasks])

  function addTask(): void {
    if (busy || tasks.length >= 50) return
    const id = nextId.current++
    pendingFocus.current = id
    setTasks((current) => [...current, { id, title: '', priority: 1 }])
  }

  function removeTask(id: number): void {
    if (busy || tasks.length === 1) return
    const index = tasks.findIndex((task) => task.id === id)
    pendingFocus.current = (tasks[index + 1] ?? tasks[index - 1])?.id ?? null
    setTasks((current) => current.filter((task) => task.id !== id))
  }

  function nextTask(event: KeyboardEvent<HTMLInputElement>, index: number): void {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
    event.preventDefault()
    const next = tasks[index + 1]
    if (next) inputs.current.get(next.id)?.focus()
    else if (tasks[index]?.title.trim()) addTask()
  }

  function submit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault()
    if (busy) return
    void onSave({ name: name.trim(), tasks: tasks.map((task) => ({ content: task.title.trim(), priority: task.priority })) })
  }

  return <Card className="animate-rise overflow-hidden">
    <form onSubmit={submit}>
      <div className="grid gap-4 p-5">
        <Field label="Template name" htmlFor="template-name">
          <Input id="template-name" autoFocus required maxLength={80} placeholder="Weekly planning" value={name} disabled={busy} onChange={(event) => setName(event.target.value)} />
        </Field>
        <fieldset className="min-w-0" disabled={busy} aria-describedby="template-tasks-hint">
          <legend className="mb-1.5 text-xs font-medium">Task titles</legend>
          <div className="space-y-2">
            {tasks.map((task, index) => <div key={task.id} className="flex items-center gap-2">
              <span aria-hidden="true" className="w-5 shrink-0 text-center text-xs tabular-nums text-subtle-foreground">{index + 1}</span>
              <Input
                ref={(input) => { if (input) inputs.current.set(task.id, input); else inputs.current.delete(task.id) }}
                className="min-w-0"
                aria-label={`Task title ${index + 1}`}
                required
                maxLength={500}
                placeholder="Task title"
                value={task.title}
                onChange={(event) => setTasks((current) => current.map((row) => row.id === task.id ? { ...row, title: event.target.value } : row))}
                onKeyDown={(event) => nextTask(event, index)}
              />
              <PrioritySelect value={task.priority} ariaLabel={`Priority for task ${index + 1}`} disabled={busy} onChange={(priority) => setTasks((current) => current.map((row) => row.id === task.id ? { ...row, priority } : row))} />
              <Button type="button" size="icon" variant="ghost" className="shrink-0 hover:bg-destructive-soft hover:text-destructive" aria-label={`Remove task ${index + 1}`} disabled={busy || tasks.length === 1} onClick={() => removeTask(task.id)}><X size={14} /></Button>
            </div>)}
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <Button type="button" variant="outline" size="sm" disabled={busy || tasks.length >= 50} onClick={addTask}><Plus size={14} />Add task</Button>
            <span className="text-[11px] tabular-nums text-muted-foreground">{tasks.length} / 50 tasks</span>
          </div>
          <p id="template-tasks-hint" className="mt-2 text-[11px] leading-4 text-muted-foreground">Set a title and priority for each task. Press Enter to add the next task.</p>
        </fieldset>
      </div>
      <div className="flex justify-end gap-2 border-t border-border bg-muted/40 px-5 py-3">
        <Button type="button" variant="ghost" disabled={busy} onClick={onCancel}>Cancel</Button>
        <Button type="submit" disabled={busy || !name.trim() || tasks.some((task) => !task.title.trim())}>{busy && <LoaderCircle size={14} className="animate-spin" />}{template ? 'Save changes' : 'Save template'}</Button>
      </div>
    </form>
  </Card>
}
