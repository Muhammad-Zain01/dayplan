import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { LoaderCircle, Target } from 'lucide-react'
import type { Goal, GoalDraft, GoalWithProgress } from '../../../../shared/domain'
import { canBeParent } from '../../../../shared/goalProgress'
import { GoalDraftSchema } from '../../../../shared/goalSchemas'
import { nextPeriodStart, periodLabel, periodLastDay, periodStartFor, startOfLocalDay, type PeriodType } from '../../../../shared/period'
import { DatePicker } from '@/components/DatePicker'
import { PrioritySelect } from '@/components/PrioritySelect'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader } from '@/components/ui/dialog'
import { Field, Notice } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Segmented } from '@/components/ui/segmented'
import { Select, SelectContent, SelectItem, SelectItemText, SelectTrigger, SelectValue } from '@/components/ui/select'
import { errorMessage } from '@/lib/errors'
import { cn } from '@/lib/utils'
import { parseAmount } from './goalText'

const PERIOD_OPTIONS = [{ value: 'week' as const, label: 'Week' }, { value: 'month' as const, label: 'Month' }, { value: 'year' as const, label: 'Year' }]
const UNIT_SUGGESTIONS = ['hours', 'sessions', 'tasks', 'pages', 'km', 'kg']
const NO_PARENT = 'none'

export interface GoalEditorRequest {
  goal: GoalWithProgress | null
  periodType: PeriodType
  periodStart: string
}

/** Goals that could be the parent of a goal in this period. */
async function loadParentCandidates(periodType: PeriodType, periodStart: string): Promise<Goal[]> {
  if (periodType === 'year') return []
  const days = [startOfLocalDay(periodStart), startOfLocalDay(periodLastDay(periodType, periodStart))]
  const periods = new Map<string, [PeriodType, string]>()
  for (const day of days) {
    for (const type of periodType === 'week' ? ['month', 'year'] as const : ['year'] as const) {
      const start = periodStartFor(type, day)
      periods.set(`${type}:${start}`, [type, start])
    }
  }
  const lists = await Promise.all([...periods.values()].map(([type, start]) => window.dayplan.listPeriodGoals(type, start)))
  return lists.flat().filter((goal) => goal.reviewedAt === null && canBeParent(goal, { periodType, periodStart }))
}

export function GoalEditorDialog({ request, onClose }: { request: GoalEditorRequest | null; onClose: () => void }) {
  return <Dialog open={request !== null} onOpenChange={(open) => { if (!open) onClose() }}>
    <DialogContent className="w-[min(94vw,480px)]">
      {request && <GoalEditorForm key={request.goal?.id ?? 'new'} request={request} onClose={onClose} />}
    </DialogContent>
  </Dialog>
}

function GoalEditorForm({ request, onClose }: { request: GoalEditorRequest; onClose: () => void }) {
  const { goal } = request
  const [periodType, setPeriodType] = useState<PeriodType>(request.periodType)
  const [periodStart, setPeriodStart] = useState(request.periodStart)
  const [title, setTitle] = useState(goal?.title ?? '')
  const [target, setTarget] = useState(goal ? String(goal.targetValue) : '')
  const [unit, setUnit] = useState(goal?.unit ?? '')
  const [priority, setPriority] = useState(goal?.priority ?? 1)
  const [deadline, setDeadline] = useState(goal?.deadline ?? periodLastDay(request.periodType, request.periodStart))
  const [parentGoalId, setParentGoalId] = useState<string | null>(goal?.parentGoalId ?? null)
  const [parents, setParents] = useState<Goal[] | null>(null)
  const [submitted, setSubmitted] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    setParents(null)
    void loadParentCandidates(periodType, periodStart)
      .then((candidates) => { if (active) setParents(candidates.filter((candidate) => candidate.id !== goal?.id)) })
      .catch(() => { if (active) setParents([]) })
    return () => { active = false }
  }, [periodType, periodStart, goal?.id])

  const periodChoices = useMemo(() => {
    const current = periodStartFor(periodType, new Date())
    return [...new Set([current, nextPeriodStart(periodType, current), periodStart])].sort()
  }, [periodType, periodStart])

  const draft: GoalDraft = {
    periodType, periodStart, title, targetValue: parseAmount(target), unit, priority, deadline,
    parentGoalId: parents?.some((parent) => parent.id === parentGoalId) || parents === null ? parentGoalId : null,
  }
  const validation = GoalDraftSchema.safeParse(draft)
  const issueFor = (field: keyof GoalDraft): string | undefined => submitted && !validation.success
    ? validation.error.issues.find((issue) => issue.path[0] === field)?.message
    : undefined

  function changePeriod(type: PeriodType, start: string): void {
    setPeriodType(type)
    setPeriodStart(start)
    setDeadline(periodLastDay(type, start))
    setParentGoalId(null)
  }

  async function save(event: FormEvent): Promise<void> {
    event.preventDefault()
    setSubmitted(true)
    setError(null)
    if (!validation.success || saving) return
    setSaving(true)
    try {
      if (goal) await window.dayplan.updateGoal(goal.id, draft)
      else await window.dayplan.createGoal(draft)
      onClose()
    } catch (caught) {
      setError(errorMessage(caught, 'The goal could not be saved.'))
    } finally {
      setSaving(false)
    }
  }

  const message = (text: string | undefined) => text && <span role="alert" className="text-destructive">{text}</span>

  return <>
    <DialogHeader icon={<Target size={17} />} title={goal ? 'Edit goal' : 'New goal'} description="Give it a number, so you can see how close you are." />
    <form noValidate onSubmit={(event) => void save(event)}>
      <div className="grid gap-4 px-5 py-4">
        <div className="grid grid-cols-[auto_1fr] items-end gap-3">
          <Segmented label="Goal period" value={periodType} options={PERIOD_OPTIONS} onChange={(type) => changePeriod(type, periodStartFor(type, new Date()))} />
          <Select value={periodStart} onValueChange={(start) => changePeriod(periodType, start)}>
            <SelectTrigger aria-label="Which period"><SelectValue /></SelectTrigger>
            <SelectContent>{periodChoices.map((start) => <SelectItem key={start} value={start}><SelectItemText>{periodLabel(periodType, start)}</SelectItemText></SelectItem>)}</SelectContent>
          </Select>
        </div>
        <Field label="Goal" htmlFor="goal-title" hint={message(issueFor('title'))}>
          <Input id="goal-title" autoFocus maxLength={120} placeholder="Focus on deep work" value={title} aria-invalid={Boolean(issueFor('title'))} onChange={(event) => setTitle(event.target.value)} />
        </Field>
        <div className="grid grid-cols-[120px_1fr] gap-3">
          <Field label="Target" htmlFor="goal-target" hint={message(issueFor('targetValue'))}>
            <Input id="goal-target" inputMode="decimal" placeholder="20" value={target} aria-invalid={Boolean(issueFor('targetValue'))} onChange={(event) => setTarget(event.target.value)} className="tabular" />
          </Field>
          <Field label="Unit" htmlFor="goal-unit" hint={message(issueFor('unit'))}>
            <Input id="goal-unit" maxLength={24} placeholder="hours" value={unit} aria-invalid={Boolean(issueFor('unit'))} onChange={(event) => setUnit(event.target.value)} />
          </Field>
          <div className="col-span-2 -mt-1.5 flex flex-wrap gap-1.5" role="group" aria-label="Unit suggestions">
            {UNIT_SUGGESTIONS.map((suggestion) => <button key={suggestion} type="button" aria-pressed={unit === suggestion} onClick={() => setUnit(suggestion)} className={cn('h-6 rounded-md px-2 text-[11px] font-medium transition-colors', unit === suggestion ? 'bg-primary-soft text-primary' : 'bg-secondary text-muted-foreground hover:text-foreground')}>{suggestion}</button>)}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Priority"><PrioritySelect value={priority} onChange={setPriority} ariaLabel="Goal priority" /></Field>
          <Field label="Deadline" hint={message(issueFor('deadline'))}><DatePicker label="Choose goal deadline" value={deadline} onChange={setDeadline} showShortcuts={false} clearable={false} /></Field>
        </div>
        {periodType !== 'year' && parents !== null && parents.length > 0 && <Field label="Supports (optional)">
          <Select value={draft.parentGoalId ?? NO_PARENT} onValueChange={(value) => setParentGoalId(value === NO_PARENT ? null : value)}>
            <SelectTrigger aria-label="Parent goal"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={NO_PARENT}><SelectItemText>No parent goal</SelectItemText></SelectItem>
              {parents.map((parent) => <SelectItem key={parent.id} value={parent.id}><SelectItemText>{parent.title} · {periodLabel(parent.periodType, parent.periodStart)}</SelectItemText></SelectItem>)}
            </SelectContent>
          </Select>
        </Field>}
        {error && <Notice tone="error">{error}</Notice>}
      </div>
      <DialogFooter>
        <Button type="button" variant="ghost" disabled={saving} onClick={onClose}>Cancel</Button>
        <Button type="submit" disabled={saving}>{saving && <LoaderCircle size={14} className="animate-spin" />}{goal ? 'Save changes' : 'Create goal'}</Button>
      </DialogFooter>
    </form>
  </>
}
