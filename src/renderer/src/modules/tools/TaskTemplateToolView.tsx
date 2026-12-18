import { useEffect, useState } from 'react'
import { ListChecks, LoaderCircle, Pencil, Play, Plus, Trash2 } from 'lucide-react'
import type { TaskTemplate, TaskTemplateDraft } from '../../../../shared/domain'
import { Button } from '../../components/ui/button'
import { Card } from '../../components/ui/card'
import { useConfirm } from '../../components/ui/confirm'
import { Notice } from '../../components/ui/field'
import { EmptyState } from '../../components/EmptyState'
import { PriorityIndicator } from '../../components/PrioritySelect'
import { formatDateKey } from '../../lib/format'
import { errorMessage } from '../../lib/errors'
import { ReadOnlySourceBanner, SourceErrorNotice } from '../sources/DataSourceSwitch'
import { useReadSource } from '../sources/ReadSourceContext'
import { subscribeToSource } from '../sources/sourceChanges'
import type { ProductivityToolViewProps } from './ProductivityToolRegistry'
import { TaskTemplateEditor } from './TaskTemplateEditor'
import { TaskTemplateRunDialog } from './TaskTemplateRunDialog'

export function TaskTemplateToolView({ connected }: ProductivityToolViewProps) {
  const [templates, setTemplates] = useState<TaskTemplate[]>([])
  const [loading, setLoading] = useState(true)
  const [editingTemplate, setEditingTemplate] = useState<TaskTemplate | null>(null)
  const [editorOpen, setEditorOpen] = useState(false)
  const [runningTemplate, setRunningTemplate] = useState<TaskTemplate | null>(null)
  const [runError, setRunError] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const confirm = useConfirm()
  const { source } = useReadSource()
  const readOnly = source === 'supabase'

  useEffect(() => {
    let active = true
    const load = (): void => {
      void window.dayplan.listTaskTemplates(source)
        .then((items) => { if (active) { setTemplates(items); setLoadError(null) } })
        .catch((caught: unknown) => { if (active) setLoadError(errorMessage(caught, 'Templates could not be loaded.')) })
        .finally(() => { if (active) setLoading(false) })
    }
    setTemplates([])
    setLoading(true)
    setLoadError(null)
    setEditorOpen(false)
    setRunningTemplate(null)
    load()
    const unsubscribe = subscribeToSource(source, load)
    return () => { active = false; unsubscribe() }
  }, [source, attempt])

  function startNew(): void {
    setEditingTemplate(null)
    setError(null)
    setNotice(null)
    setEditorOpen(true)
  }

  function startEdit(template: TaskTemplate): void {
    setEditingTemplate(template)
    setError(null)
    setNotice(null)
    setEditorOpen(true)
  }

  async function save(draft: TaskTemplateDraft): Promise<void> {
    if (busyId !== null) return
    setBusyId('editor')
    setError(null)
    try {
      if (editingTemplate) await window.dayplan.updateTaskTemplate(editingTemplate.id, draft)
      else await window.dayplan.createTaskTemplate(draft)
      setTemplates(await window.dayplan.listTaskTemplates())
      setEditorOpen(false)
      setNotice(editingTemplate ? 'Template updated.' : 'Template saved. Run it whenever you need these tasks.')
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The template could not be saved.')
    } finally {
      setBusyId(null)
    }
  }

  function startRun(template: TaskTemplate): void {
    setRunningTemplate(template)
    setRunError(null)
  }

  async function run(dueDate: string): Promise<void> {
    if (!runningTemplate || busyId !== null || !dueDate) return
    const template = runningTemplate
    setBusyId(template.id)
    setRunError(null)
    setError(null)
    setNotice(null)
    try {
      const result = await window.dayplan.runTaskTemplate(template.id, dueDate)
      setRunningTemplate(null)
      if (result.error) setError(`${result.createdCount} of ${result.totalCount} tasks created. ${result.error} Tasks already created remain in Todoist; running this template again creates the full list again.`)
      else setNotice(`${result.createdCount} ${result.createdCount === 1 ? 'task' : 'tasks'} created in Todoist Inbox for ${formatDateKey(dueDate, { month: 'short', day: 'numeric', year: 'numeric' })}.`)
    } catch (caught) {
      setRunError(caught instanceof Error ? caught.message : 'The template could not be run.')
    } finally {
      setBusyId(null)
    }
  }

  async function remove(template: TaskTemplate): Promise<void> {
    const accepted = await confirm({ title: `Delete “${template.name}”?`, description: 'Tasks already created in Todoist will remain.', confirmLabel: 'Delete template', destructive: true })
    if (!accepted) return
    setBusyId(template.id)
    setError(null)
    setNotice(null)
    try {
      await window.dayplan.deleteTaskTemplate(template.id)
      setTemplates((current) => current.filter((item) => item.id !== template.id))
      if (editingTemplate?.id === template.id) setEditorOpen(false)
      setNotice('Template deleted.')
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The template could not be deleted.')
    } finally {
      setBusyId(null)
    }
  }

  return <div className="space-y-4">
    <ReadOnlySourceBanner />
    {loadError && <SourceErrorNotice message={loadError} onRetry={() => setAttempt((count) => count + 1)} />}
    {!connected && !readOnly && <Notice tone="warning">Connect Todoist in Settings to run templates. You can still save them.</Notice>}
    {notice && <Notice tone="success">{notice}</Notice>}
    {error && <Notice tone="error">{error}</Notice>}

    {editorOpen && <TaskTemplateEditor key={editingTemplate?.id ?? 'new'} template={editingTemplate} busy={busyId !== null} onSave={save} onCancel={() => setEditorOpen(false)} />}

    {runningTemplate && <TaskTemplateRunDialog template={runningTemplate} busy={busyId !== null} error={runError} onRun={run} onCancel={() => setRunningTemplate(null)} />}

    {!readOnly && !editorOpen && templates.length > 0 && <div className="flex justify-end"><Button onClick={startNew}><Plus size={15} />New template</Button></div>}

    {loading ? <div className="flex justify-center py-12"><LoaderCircle size={18} className="animate-spin text-muted-foreground" /></div>
      : loadError ? null : templates.length === 0 && !editorOpen ? <Card><EmptyState icon={ListChecks} {...(readOnly ? { title: 'No templates in this backup' } : { title: 'No templates yet', description: 'Save routines you repeat, then choose a date to add them to Todoist.', actionLabel: 'New template', onAction: startNew })} /></Card>
        : <div className="stagger grid gap-3 md:grid-cols-2 xl:grid-cols-3">{templates.map((template) => <Card key={template.id} className="group lift flex flex-col p-4 hover:border-border-strong">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h3 className="truncate text-sm font-semibold">{template.name}</h3>
              <p className="mt-0.5 text-xs text-muted-foreground">{template.tasks.length} {template.tasks.length === 1 ? 'task' : 'tasks'}</p>
            </div>
            {!readOnly && <div className="flex shrink-0 gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
              <Button size="icon" variant="ghost" className="h-7 w-7" aria-label={`Edit ${template.name}`} title="Edit" disabled={busyId !== null} onClick={() => startEdit(template)}><Pencil size={13} /></Button>
              <Button size="icon" variant="ghost" className="h-7 w-7 hover:bg-destructive-soft hover:text-destructive" aria-label={`Delete ${template.name}`} title="Delete" disabled={busyId !== null} onClick={() => { void remove(template) }}><Trash2 size={13} /></Button>
            </div>}
          </div>
          <ul className="mt-3 flex-1 space-y-1.5">{template.tasks.slice(0, 4).map((task, index) => <li key={`${index}-${task.content}`} className="flex items-center gap-2 text-xs text-muted-foreground"><span className="h-3 w-3 shrink-0 rounded-full border border-border-strong" /><span className="min-w-0 flex-1 truncate">{task.content}</span><PriorityIndicator priority={task.priority} /></li>)}{template.tasks.length > 4 && <li className="pl-5 text-xs text-subtle-foreground">+{template.tasks.length - 4} more</li>}</ul>
          {!readOnly && <Button className="mt-4 w-full" variant="soft" disabled={!connected || busyId !== null} onClick={() => startRun(template)}>{busyId === template.id ? <LoaderCircle size={14} className="animate-spin" /> : <Play size={13} />}Add to Todoist</Button>}
        </Card>)}</div>}
  </div>
}
