import { useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight, Plus, RefreshCw, Target } from 'lucide-react'
import type { GoalWithProgress, ReadSource } from '../../../../shared/domain'
import { periodLabel, periodStartFor, PERIOD_TYPES, shiftPeriod, type PeriodType } from '../../../../shared/period'
import { EmptyState } from '@/components/EmptyState'
import { PageHeader } from '@/components/PageHeader'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { useConfirm } from '@/components/ui/confirm'
import { Notice } from '@/components/ui/field'
import { Skeleton } from '@/components/ui/skeleton'
import { errorMessage } from '@/lib/errors'
import { DataSourceSwitch, ReadOnlySourceBanner, SourceErrorNotice } from '@/modules/sources/DataSourceSwitch'
import { useReadSource } from '@/modules/sources/ReadSourceContext'
import { AddProgressDialog } from './AddProgressDialog'
import { GoalCard, type GoalActions } from './GoalCard'
import { GoalEditorDialog, type GoalEditorRequest } from './GoalEditorDialog'
import { GoalProgressHistory } from './GoalProgressHistory'
import { ReviewHistory } from './ReviewHistory'
import { CURRENT_PERIOD_TITLES } from './goalText'
import { usePeriodGoals } from './usePeriodGoals'

export function GoalsPage() {
  const confirm = useConfirm()
  const { source } = useReadSource()
  const [editor, setEditor] = useState<GoalEditorRequest | null>(null)
  const [progressGoal, setProgressGoal] = useState<GoalWithProgress | null>(null)
  const [historyGoal, setHistoryGoal] = useState<GoalWithProgress | null>(null)
  const [error, setError] = useState<string | null>(null)
  const readOnly = source === 'supabase'
  const [sourceError, setSourceError] = useState<string | null>(null)
  useEffect(() => setSourceError(null), [source])

  async function remove(goal: GoalWithProgress): Promise<void> {
    const accepted = await confirm({ title: `Delete “${goal.title}”?`, description: 'Its logged progress is deleted too.', confirmLabel: 'Delete goal', destructive: true })
    if (!accepted) return
    setError(null)
    try {
      await window.dayplan.deleteGoal(goal.id)
    } catch (caught) {
      setError(errorMessage(caught, 'The goal could not be deleted.'))
    }
  }

  const actions: GoalActions = {
    onAddProgress: setProgressGoal,
    onShowProgress: setHistoryGoal,
    onEdit: (goal) => setEditor({ goal, periodType: goal.periodType, periodStart: goal.periodStart }),
    onDelete: (goal) => void remove(goal),
  }

  return <div className="animate-rise">
    <PageHeader title="Goals" actions={<DataSourceSwitch />} />
    <ReadOnlySourceBanner />
    {error && <Notice tone="error" className="mb-4">{error}</Notice>}
    {readOnly && sourceError ? <SourceErrorNotice message={sourceError} onRetry={() => setSourceError(null)} /> : <div className="grid gap-8">
      {PERIOD_TYPES.map((periodType) => <GoalSection key={periodType} periodType={periodType} source={source} readOnly={readOnly} actions={actions} onError={setSourceError} onCreate={(periodStart) => setEditor({ goal: null, periodType, periodStart })} />)}
      <ReviewHistory source={source} />
    </div>}
    <GoalEditorDialog request={editor} onClose={() => setEditor(null)} />
    <AddProgressDialog goal={progressGoal} onClose={() => setProgressGoal(null)} />
    <GoalProgressHistory goal={historyGoal} source={source} onClose={() => setHistoryGoal(null)} />
  </div>
}

function GoalSection({ periodType, source, readOnly, actions, onError, onCreate }: { periodType: PeriodType; source: ReadSource; readOnly: boolean; actions: GoalActions; onError: (message: string) => void; onCreate: (periodStart: string) => void }) {
  const current = periodStartFor(periodType, new Date())
  const [periodStart, setPeriodStart] = useState(current)
  const { goals, error, reload } = usePeriodGoals(periodType, periodStart, source)
  useEffect(() => { if (error) onError(error) }, [error, onError])
  const isCurrent = periodStart === current
  const canCreate = !readOnly && periodStart >= current
  const title = isCurrent ? CURRENT_PERIOD_TITLES[periodType] : periodLabel(periodType, periodStart)
  const completed = goals?.filter((goal) => goal.status === 'completed').length ?? 0

  return <section aria-label={title}>
    <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2">
      <div className="min-w-0 flex-1">
        <h2 className="text-[15px] font-semibold tracking-[-0.015em]">{title}</h2>
        <p className="text-xs text-muted-foreground">{isCurrent ? periodLabel(periodType, periodStart) : periodStart < current ? `Past ${periodType}` : `Upcoming ${periodType}`}{goals && goals.length > 0 && ` · ${completed} of ${goals.length} completed`}</p>
      </div>
      <div className="flex items-center gap-1">
        {!isCurrent && <Button size="sm" variant="ghost" onClick={() => setPeriodStart(current)}>{CURRENT_PERIOD_TITLES[periodType]}</Button>}
        <Button size="icon" variant="ghost" aria-label={`Previous ${periodType}`} onClick={() => setPeriodStart(shiftPeriod(periodType, periodStart, -1))}><ChevronLeft size={15} /></Button>
        <Button size="icon" variant="ghost" aria-label={`Next ${periodType}`} onClick={() => setPeriodStart(shiftPeriod(periodType, periodStart, 1))}><ChevronRight size={15} /></Button>
      </div>
      {canCreate && <Button size="sm" variant="outline" aria-label={`New goal for ${title.toLowerCase()}`} onClick={() => onCreate(periodStart)}><Plus size={13} />New goal</Button>}
    </div>
    {error ? <Notice tone="error" className="items-center justify-between"><span>{error}</span><Button size="sm" variant="outline" onClick={() => void reload()}><RefreshCw size={13} />Retry</Button></Notice>
      : goals === null ? <Skeleton className="h-36 w-full rounded-2xl" />
        : goals.length === 0 ? <Card><EmptyState icon={Target} title={canCreate ? `Set ${isCurrent ? 'a' : 'an upcoming'} goal for the ${periodType}` : 'No goals in this period'} {...(canCreate ? { description: 'For example: “Focus 20 hours this week”.', actionLabel: 'New goal', onAction: () => onCreate(periodStart) } : {})} /></Card>
          : <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{goals.map((goal) => <GoalCard key={goal.id} goal={goal} readOnly={readOnly} actions={actions} />)}</div>}
  </section>
}
