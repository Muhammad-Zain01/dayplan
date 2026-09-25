import { useEffect, useState, type FormEvent } from 'react'
import { Check, LoaderCircle, Pencil, Play, Plus, Trash2 } from 'lucide-react'
import type { TaskTemplate, TaskTemplateDraft } from '../../../../shared/domain'
import { Button } from '../../components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/card'
import { Input, Textarea } from '../../components/ui/input'
import type { ProductivityToolViewProps } from './ProductivityToolRegistry'

export function TaskTemplateToolView({ connected }: ProductivityToolViewProps) {
  const [templates, setTemplates] = useState<TaskTemplate[]>([])
  const [loading, setLoading] = useState(true)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editorOpen, setEditorOpen] = useState(false)
  const [name, setName] = useState('')
  const [taskLines, setTaskLines] = useState('')
  const [busyId, setBusyId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    void window.dayplan.listTaskTemplates()
      .then((items) => { if (active) setTemplates(items) })
      .catch((caught: unknown) => { if (active) setError(caught instanceof Error ? caught.message : 'Templates could not be loaded.') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  function startNew(): void {
    setEditingId(null)
    setName('')
    setTaskLines('')
    setError(null)
    setNotice(null)
    setEditorOpen(true)
  }

  function startEdit(template: TaskTemplate): void {
    setEditingId(template.id)
    setName(template.name)
    setTaskLines(template.tasks.join('\n'))
    setError(null)
    setNotice(null)
    setEditorOpen(true)
  }

  async function save(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    const draft: TaskTemplateDraft = {
      name: name.trim(),
      tasks: taskLines.split('\n').map((task) => task.trim()).filter(Boolean),
    }
    if (!draft.name || draft.tasks.length === 0) {
      setError('Add a name and at least one task.')
      return
    }
    setBusyId('editor')
    setError(null)
    try {
      if (editingId) await window.dayplan.updateTaskTemplate(editingId, draft)
      else await window.dayplan.createTaskTemplate(draft)
      setTemplates(await window.dayplan.listTaskTemplates())
      setEditorOpen(false)
      setNotice(editingId ? 'Template updated.' : 'Template saved. Run it whenever you need these tasks.')
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The template could not be saved.')
    } finally {
      setBusyId(null)
    }
  }

  async function run(template: TaskTemplate): Promise<void> {
    setBusyId(template.id)
    setError(null)
    setNotice(null)
    try {
      const result = await window.dayplan.runTaskTemplate(template.id)
      if (result.error) setError(`${result.createdCount} of ${result.totalCount} tasks created. ${result.error}`)
      else setNotice(`${result.createdCount} ${result.createdCount === 1 ? 'task' : 'tasks'} created in Todoist Inbox.`)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The template could not be run.')
    } finally {
      setBusyId(null)
    }
  }

  async function remove(template: TaskTemplate): Promise<void> {
    if (!window.confirm(`Delete the “${template.name}” template? Tasks already created in Todoist will remain.`)) return
    setBusyId(template.id)
    setError(null)
    setNotice(null)
    try {
      await window.dayplan.deleteTaskTemplate(template.id)
      setTemplates((current) => current.filter((item) => item.id !== template.id))
      if (editingId === template.id) setEditorOpen(false)
      setNotice('Template deleted.')
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The template could not be deleted.')
    } finally {
      setBusyId(null)
    }
  }

  return <div className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-xs leading-5 text-muted-foreground">Save a list once. Running it creates fresh tasks in your Todoist Inbox.</p>
      <Button size="sm" onClick={startNew}><Plus size={15} />New template</Button>
    </div>
    {!connected && <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">Connect Todoist in Settings before running a template. You can still save templates now.</div>}
    {notice && <p role="status" className="flex items-center gap-2 rounded-xl bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-200"><Check size={15} />{notice}</p>}
    {error && <p role="alert" className="rounded-xl bg-rose-50 px-4 py-3 text-xs text-rose-700 dark:bg-rose-950/30 dark:text-rose-200">{error}</p>}

    {editorOpen && <Card>
      <CardHeader><div><CardTitle>{editingId ? 'Edit template' : 'New template'}</CardTitle><p className="mt-1 text-xs text-muted-foreground">One task per line. Each run creates a new copy.</p></div></CardHeader>
      <CardContent><form onSubmit={(event) => { void save(event) }} className="grid max-w-[720px] gap-4">
        <label className="grid gap-1.5 text-xs font-semibold">Template name<Input autoFocus required maxLength={80} placeholder="Weekly planning" value={name} onChange={(event) => setName(event.target.value)} /></label>
        <label className="grid gap-1.5 text-xs font-semibold">Tasks<Textarea required rows={7} placeholder={'Review this week\nPlan top priorities\nPrepare next steps'} value={taskLines} onChange={(event) => setTaskLines(event.target.value)} /></label>
        <div className="flex gap-2"><Button size="sm" type="submit" disabled={busyId !== null}>{busyId === 'editor' && <LoaderCircle size={14} className="animate-spin" />}{editingId ? 'Save changes' : 'Save template'}</Button><Button size="sm" type="button" variant="ghost" onClick={() => setEditorOpen(false)}>Cancel</Button></div>
      </form></CardContent>
    </Card>}

    {loading ? <div className="flex justify-center py-12"><LoaderCircle size={20} className="animate-spin text-muted-foreground" /></div> : templates.length === 0 && !editorOpen ? <Card><CardContent className="flex flex-col items-center py-14 text-center"><div className="text-sm font-semibold">No templates yet</div><p className="mt-1 max-w-sm text-xs leading-5 text-muted-foreground">Create a reusable set of tasks for routines you repeat.</p><Button className="mt-4" size="sm" variant="outline" onClick={startNew}><Plus size={14} />Create template</Button></CardContent></Card> : <div className="grid gap-3 md:grid-cols-2">{templates.map((template) => <Card key={template.id} className="flex flex-col"><CardHeader className="pb-2"><div className="min-w-0"><CardTitle className="truncate text-base">{template.name}</CardTitle><p className="mt-1 text-xs text-muted-foreground">{template.tasks.length} {template.tasks.length === 1 ? 'task' : 'tasks'}</p></div></CardHeader><CardContent className="flex flex-1 flex-col"><ol className="flex-1 space-y-1.5 text-xs text-muted-foreground">{template.tasks.slice(0, 3).map((task, index) => <li key={`${index}-${task}`} className="truncate"><span className="mr-2 text-primary">{index + 1}.</span>{task}</li>)}{template.tasks.length > 3 && <li>+{template.tasks.length - 3} more</li>}</ol><div className="mt-5 flex items-center gap-2 border-t border-border pt-3"><Button size="sm" disabled={!connected || busyId !== null} onClick={() => { void run(template) }}>{busyId === template.id ? <LoaderCircle size={14} className="animate-spin" /> : <Play size={14} />}Run</Button><Button size="icon" variant="ghost" aria-label={`Edit ${template.name}`} title="Edit template" disabled={busyId !== null} onClick={() => startEdit(template)}><Pencil size={15} /></Button><Button size="icon" variant="ghost" aria-label={`Delete ${template.name}`} title="Delete template" disabled={busyId !== null} onClick={() => { void remove(template) }}><Trash2 size={15} /></Button></div></CardContent></Card>)}</div>}
  </div>
}
