import type { DashboardMetrics } from '../../../shared/domain'

const priorityInfo = [
  { value: 4, label: 'P1 Urgent', color: '#d34e61' },
  { value: 3, label: 'P2 High', color: '#d68135' },
  { value: 2, label: 'P3 Medium', color: '#4386a8' },
  { value: 1, label: 'P4 Normal', color: '#8a9a9a' },
]

export function CompletionWeekdayChart({ metrics }: { metrics: DashboardMetrics | null }) {
  if (!metrics) return <div className="grid h-44 place-items-center text-xs text-muted-foreground">Completion history is not available yet.</div>
  const stats = metrics.completionsByWeekday.map((item) => ({
    ...item,
    label: new Intl.DateTimeFormat(undefined, { weekday: 'short' }).format(new Date(2024, 0, 7 + item.weekday)),
    average: item.days ? item.total / item.days : 0,
  }))
  const peak = Math.max(1, ...stats.map((item) => item.average))
  return <div className="grid grid-cols-7 gap-2 pt-2" role="group" aria-label="Average completed tasks by weekday across available Todoist completion history">
    {stats.map((item) => <div key={item.label} className="flex flex-col items-center gap-2">
      <div tabIndex={0} aria-label={`${item.label}: ${item.average.toFixed(1)} average completions per day, ${item.total} tasks over ${item.days} days`} className="flex h-28 w-full items-end rounded-md bg-muted/45 p-1 outline-none focus-visible:ring-2 focus-visible:ring-primary/40" title={`${item.label}: ${item.average.toFixed(1)} average per day (${item.total} tasks over ${item.days} days)`}>
        <div className="w-full rounded-sm bg-primary/85 transition-[height]" style={{ height: `${Math.max(2, item.average / peak * 100)}%` }} />
      </div>
      <span className="text-[10px] text-muted-foreground">{item.label}</span>
      <span className="text-[10px] font-medium tabular-nums">{item.average.toFixed(1)}</span>
    </div>)}
  </div>
}

export function ActiveTaskMix({ metrics }: { metrics: DashboardMetrics | null }) {
  if (!metrics) return <div className="grid h-44 place-items-center text-xs text-muted-foreground">Task breakdown is not available yet.</div>
  const total = metrics.activeTasksByPriority.reduce((sum, item) => sum + item.count, 0)
  const projectTotal = metrics.activeTasksByProject.reduce((sum, item) => sum + item.count, 0)
  return <div className="grid gap-5 sm:grid-cols-2">
    <section aria-label="Active tasks by priority">
      <div className="mb-3 flex items-end justify-between"><h3 className="text-xs font-semibold">By priority</h3><span className="text-[10px] text-muted-foreground">{total} active</span></div>
      <div className="grid gap-2.5">{priorityInfo.map((priority) => {
        const count = metrics.activeTasksByPriority.find((item) => item.priority === priority.value)?.count ?? 0
        return <div key={priority.value} className="grid grid-cols-[76px_1fr_28px] items-center gap-2 text-[11px]">
          <span className="text-muted-foreground">{priority.label}</span><div className="h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full" style={{ width: `${total ? count / total * 100 : 0}%`, backgroundColor: priority.color }} /></div><span className="text-right font-medium tabular-nums">{count}</span>
        </div>
      })}</div>
    </section>
    <section aria-label="Active tasks by project">
      <div className="mb-3 flex items-end justify-between"><h3 className="text-xs font-semibold">Largest projects</h3><span className="text-[10px] text-muted-foreground">{projectTotal} shown</span></div>
      {metrics.activeTasksByProject.length ? <div className="grid gap-2.5">{metrics.activeTasksByProject.map((project) => <div key={project.projectId ?? 'inbox'} className="grid grid-cols-[minmax(68px,100px)_1fr_28px] items-center gap-2 text-[11px]" title={`${project.name}: ${project.count} active tasks`}>
        <span className="truncate text-muted-foreground">{project.name}</span><div className="h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary/75" style={{ width: `${projectTotal ? project.count / projectTotal * 100 : 0}%` }} /></div><span className="text-right font-medium tabular-nums">{project.count}</span>
      </div>)}</div> : <p className="text-[11px] text-muted-foreground">No active tasks to group by project.</p>}
    </section>
  </div>
}
