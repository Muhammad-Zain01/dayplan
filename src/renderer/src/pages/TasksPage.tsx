import { useEffect, useMemo, useRef, useState } from 'react'
import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { ArrowDownWideNarrow, ArrowUpNarrowWide, CalendarDays, CheckCircle2, ListTodo, Plus, Search, X } from 'lucide-react'
import type { TodoistProject, TodoistTask } from '../../../shared/domain'
import { DatePicker } from '@/components/DatePicker'
import { EmptyState } from '@/components/EmptyState'
import { PageHeader } from '@/components/PageHeader'
import { TaskRow } from '@/components/TaskRow'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Notice } from '@/components/ui/field'
import { Segmented } from '@/components/ui/segmented'
import { Select, SelectContent, SelectGroup, SelectItem, SelectItemText, SelectLabel, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { dateKeyOffset, todayKey } from '@/lib/format'
import { groupTasks, sortTasks, TASK_SORT_OPTIONS, type SortDirection, type TaskSortKey } from '@/lib/taskSorting'
import { cn } from '@/lib/utils'

export interface TaskSortState {
  key: TaskSortKey
  direction: SortDirection
}

interface TasksPageProps {
  mode: 'today' | 'tasks'
  tasks: TodoistTask[]
  projects: TodoistProject[]
  loading: boolean
  search: string
  showCompleted: boolean
  dateFilter: string | null
  sort: TaskSortState
  onSortChange: (sort: TaskSortState) => void
  onDateFilterChange: (value: string | null) => void
  onShowCompleted: (value: boolean) => void
  onSearch: (value: string) => void
  onCreate: () => void
  onEdit: (task: TodoistTask) => void
  onComplete: (task: TodoistTask) => Promise<void>
  onReopen: (task: TodoistTask) => Promise<void>
  onDelete: (task: TodoistTask) => Promise<void>
  onReorder: (taskId: string, position: number) => Promise<void>
}

type TaskHandlers = Pick<TasksPageProps, 'onComplete' | 'onReopen' | 'onEdit' | 'onDelete'>

export function TasksPage({ mode, tasks, projects, loading, search, showCompleted, dateFilter, sort, onSortChange, onDateFilterChange, onShowCompleted, onSearch, onCreate, onEdit, onComplete, onReopen, onDelete, onReorder }: TasksPageProps) {
  const [optimisticOrderIds, setOptimisticOrderIds] = useState<string[]>([])
  const [reordering, setReordering] = useState(false)
  const [reorderError, setReorderError] = useState<string | null>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  const isToday = mode === 'today'
  const today = todayKey()

  useEffect(() => {
    setOptimisticOrderIds([])
    setReorderError(null)
  }, [search, mode, showCompleted, sort.key, sort.direction])

  useEffect(() => {
    const focusSearch = (event: KeyboardEvent): void => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'f') {
        event.preventDefault()
        searchRef.current?.focus()
      }
    }
    window.addEventListener('keydown', focusSearch)
    return () => window.removeEventListener('keydown', focusSearch)
  }, [])

  const projectName = useMemo(() => {
    const names = new Map(projects.map((project) => [project.id, project.name]))
    return (task: TodoistTask): string => (task.project_id && names.get(task.project_id)) || (task.project_id ? 'Other project' : 'Inbox')
  }, [projects])

  const orderedTasks = useMemo(() => {
    const base = optimisticOrderIds.length === 0 ? tasks : (() => {
      const positions = new Map(optimisticOrderIds.map((id, index) => [id, index]))
      return [...tasks].sort((left, right) => (positions.get(left.id) ?? Number.MAX_SAFE_INTEGER) - (positions.get(right.id) ?? Number.MAX_SAFE_INTEGER))
    })()
    return sortTasks(base, sort.key, sort.direction, projectName)
  }, [optimisticOrderIds, tasks, sort.key, sort.direction, projectName])

  const groups = useMemo(() => groupTasks(orderedTasks, sort.key, projectName, today), [orderedTasks, sort.key, projectName, today])
  const canReorder = isToday && !showCompleted && !search.trim() && sort.key === 'manual' && sort.direction === 'asc' && orderedTasks.length > 1
  const overdueCount = tasks.filter((task) => !task.is_completed && task.due?.date && task.due.date < today).length

  async function moveTask(event: DragEndEvent): Promise<void> {
    const taskId = String(event.active.id)
    const targetId = event.over ? String(event.over.id) : null
    if (!canReorder || reordering || !targetId || taskId === targetId) return
    const currentIds = orderedTasks.map(({ id }) => id)
    const from = currentIds.indexOf(taskId)
    const to = currentIds.indexOf(targetId)
    if (from < 0 || to < 0) return
    setOptimisticOrderIds(arrayMove(currentIds, from, to))
    setReorderError(null)
    setReordering(true)
    try {
      await onReorder(taskId, to + 1)
      setOptimisticOrderIds([])
    } catch (caught) {
      setOptimisticOrderIds(currentIds)
      setReorderError(caught instanceof Error ? caught.message : 'Task order could not be saved to Todoist.')
    } finally {
      setReordering(false)
    }
  }

  const handlers: TaskHandlers = { onComplete, onReopen, onEdit, onDelete }
  const countLabel = loading ? 'Syncing…' : `${tasks.length} ${showCompleted ? 'completed' : tasks.length === 1 ? 'task' : 'tasks'}${!showCompleted && overdueCount ? ` · ${overdueCount} overdue` : ''}`

  return <div className="animate-rise">
    <PageHeader
      meta={isToday ? new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric' }).format(new Date()) : undefined}
      title={isToday ? 'Today' : 'Tasks'}
      actions={!showCompleted && <Button onClick={onCreate}><Plus size={15} />Add task</Button>}
    />

    <Card className="overflow-visible">
      <div className="flex flex-wrap items-center gap-2 border-b border-border px-3 py-2.5">
        <Segmented
          label="Task status"
          value={showCompleted ? 'done' : 'open'}
          onChange={(value) => onShowCompleted(value === 'done')}
          options={[{ value: 'open', label: <><ListTodo size={13} />Open</> }, { value: 'done', label: <><CheckCircle2 size={13} />Completed</> }]}
        />
        {!isToday && !showCompleted && <>
          <span className="mx-0.5 hidden h-5 w-px bg-border sm:block" />
          <Segmented
            label="Due date filter"
            value={dateFilter === today ? 'today' : dateFilter === dateKeyOffset(1) ? 'tomorrow' : dateFilter === null ? 'all' : 'custom'}
            onChange={(value) => onDateFilterChange(value === 'today' ? today : value === 'tomorrow' ? dateKeyOffset(1) : value === 'all' ? null : dateFilter)}
            options={[{ value: 'today', label: 'Today' }, { value: 'tomorrow', label: 'Tomorrow' }, { value: 'all', label: 'All dates' }, ...(dateFilter && dateFilter !== today && dateFilter !== dateKeyOffset(1) ? [{ value: 'custom' as const, label: 'Custom' }] : [])]}
          />
          <DatePicker variant="compact" side="bottom" showShortcuts={false} value={dateFilter ?? ''} onChange={(value) => onDateFilterChange(value || null)} />
        </>}

        <div className="ml-auto flex flex-1 basis-[300px] items-center justify-end gap-2">
          <div className="relative min-w-[140px] max-w-[260px] flex-1">
            <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-subtle-foreground" />
            <input ref={searchRef} aria-label="Search tasks" placeholder="Search" value={search} onChange={(event) => onSearch(event.target.value)} className="h-8 w-full rounded-lg border border-transparent bg-secondary pl-8 pr-14 text-[13px] outline-none transition-[border-color,background-color,box-shadow] placeholder:text-subtle-foreground hover:bg-border/70 focus:border-primary focus:bg-card focus:ring-[3px] focus:ring-ring" />
            {search
              ? <button type="button" aria-label="Clear search" onClick={() => onSearch('')} className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground"><X size={12} /></button>
              : <kbd className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 rounded border border-border bg-card px-1 text-[10px] text-subtle-foreground">⌘F</kbd>}
          </div>
          <SortControl sort={sort} onChange={onSortChange} />
        </div>
      </div>

      <div className="px-3 py-2">
        {reorderError && <Notice tone="error" className="my-2">{reorderError}</Notice>}
        {loading && tasks.length === 0 ? <TaskListSkeleton />
          : orderedTasks.length === 0 ? <EmptyState
            icon={showCompleted ? CheckCircle2 : isToday ? CalendarDays : ListTodo}
            title={search ? 'No matches' : showCompleted ? 'Nothing completed yet' : isToday ? 'All clear for today' : 'No tasks here'}
            {...(search ? { description: `Nothing matches “${search}”.` } : {})}
            onAction={search || showCompleted ? undefined : onCreate}
          />
            : <div role="list" aria-label={isToday ? 'Today tasks' : 'Tasks'} className={cn('transition-opacity duration-200', loading && 'opacity-60')}>
              {canReorder
                ? <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={(event) => { void moveTask(event) }}>
                  <SortableContext items={orderedTasks.map(({ id }) => id)} strategy={verticalListSortingStrategy}>
                    {orderedTasks.map((task) => <SortableTaskRow key={task.id} task={task} projectName={projectName(task)} disabled={reordering} {...handlers} />)}
                  </SortableContext>
                </DndContext>
                : groups.map((group) => <section key={group.id} aria-label={group.label || undefined} className="mb-1 last:mb-0">
                  {group.label && <div className="sticky top-0 z-10 -mx-1 flex items-center gap-2 bg-card/95 px-3.5 pb-1.5 pt-3 backdrop-blur">
                    <span className={cn('text-xs font-semibold', group.tone === 'danger' ? 'text-destructive' : group.tone === 'accent' ? 'text-primary' : 'text-foreground')}>{group.label}</span>
                    <span className="tabular rounded-md bg-secondary px-1.5 text-[10px] font-medium leading-4 text-muted-foreground">{group.tasks.length}</span>
                    <span className="h-px flex-1 bg-border" />
                  </div>}
                  {group.tasks.map((task) => <div key={task.id} role="listitem"><TaskRow task={task} projectName={projectName(task)} {...handlers} /></div>)}
                </section>)}
            </div>}
      </div>
      <div className="flex items-center justify-between border-t border-border px-4 py-2 text-[11px] text-muted-foreground">
        <span className="tabular">{countLabel}</span>
        <span>{canReorder ? 'Drag to reorder' : sort.key === 'manual' ? 'Todoist order' : `Sorted by ${TASK_SORT_OPTIONS.find((option) => option.value === sort.key)?.label.toLowerCase()}`}</span>
      </div>
    </Card>
  </div>
}

function SortControl({ sort, onChange }: { sort: TaskSortState; onChange: (sort: TaskSortState) => void }) {
  const DirectionIcon = sort.direction === 'asc' ? ArrowUpNarrowWide : ArrowDownWideNarrow
  return <div className="flex shrink-0 items-center rounded-lg border border-border bg-card shadow-card">
    <Select value={sort.key} onValueChange={(key) => onChange({ ...sort, key: key as TaskSortKey })}>
      <SelectTrigger aria-label="Sort tasks by" className="h-8 w-auto gap-1.5 rounded-l-lg rounded-r-none border-0 bg-transparent pl-2.5 pr-2 text-xs font-medium shadow-none hover:bg-accent data-[state=open]:ring-0">
        <span className="text-muted-foreground">Sort</span>
        <SelectValue />
      </SelectTrigger>
      <SelectContent align="end" className="min-w-[170px]">
        <SelectGroup>
          <SelectLabel>Sort by</SelectLabel>
          {TASK_SORT_OPTIONS.map((option) => <SelectItem key={option.value} value={option.value}><SelectItemText>{option.label}</SelectItemText></SelectItem>)}
        </SelectGroup>
      </SelectContent>
    </Select>
    <span className="h-4 w-px bg-border" />
    <button
      type="button"
      aria-label={sort.direction === 'asc' ? 'Sort ascending. Switch to descending' : 'Sort descending. Switch to ascending'}
      title={sort.direction === 'asc' ? 'Ascending' : 'Descending'}
      onClick={() => onChange({ ...sort, direction: sort.direction === 'asc' ? 'desc' : 'asc' })}
      className="flex h-8 w-8 items-center justify-center rounded-r-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
    >
      <DirectionIcon key={sort.direction} size={14} className="[animation:pop-in_0.2s_var(--ease-out-soft)]" />
    </button>
  </div>
}

function TaskListSkeleton() {
  return <div className="grid gap-4 px-2.5 py-3">{[70, 45, 60, 35, 52].map((width) => <div key={width} className="flex gap-3"><Skeleton className="h-[18px] w-[18px] rounded-full" /><div className="flex-1"><Skeleton className="h-3.5" style={{ width: `${width}%` }} /><Skeleton className="mt-2 h-3 w-20" /></div></div>)}</div>
}

function SortableTaskRow({ task, projectName, disabled, ...handlers }: TaskHandlers & { task: TodoistTask; projectName: string; disabled: boolean }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: task.id, disabled })
  return <div ref={setNodeRef} role="listitem" style={{ transform: CSS.Transform.toString(transform), transition }} className={cn('relative rounded-xl', isDragging && 'z-20 bg-card shadow-raised ring-1 ring-border')}>
    <TaskRow task={task} projectName={projectName} {...handlers} reorderable dragHandleRef={setActivatorNodeRef} dragHandleAttributes={attributes} dragHandleListeners={listeners} />
  </div>
}
