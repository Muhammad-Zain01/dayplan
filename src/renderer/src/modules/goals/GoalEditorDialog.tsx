import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { LoaderCircle, Target } from 'lucide-react'
import type { Goal, GoalDraft, GoalWithProgress } from '../../../../shared/domain'
import type { GoalMeasure, GoalType } from '../../../../shared/goalKinds'
import { canBeParent } from '../../../../shared/goalProgress'
import { GoalDraftSchema } from '../../../../shared/goalSchemas'
import { nextPeriodStart, periodLabel, periodLastDay, periodStartFor, startOfLocalDay, type PeriodType } from '../../../../shared/period'
import { DatePicker } from '@/components/DatePicker'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader } from '@/components/ui/dialog'
import { Field, Notice } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Segmented } from '@/components/ui/segmented'
import { Select, SelectContent, SelectItem, SelectItemText, SelectTrigger, SelectValue } from '@/components/ui/select'
import { errorMessage } from '@/lib/errors'
import { cn } from '@/lib/utils'
import { ChecklistField, checklistFromRows, checklistRows } from './ChecklistField'
import { parseAmount, TYPE_LABELS } from './goalText'
import { StagesField, stagesFromText } from './StagesField'

const PERIOD_OPTIONS = [{ value: 'week' as const, label: 'Week' }, { value: 'month' as const, label: 'Month' }, { value: 'year' as const, label: 'Year' }]
const UNIT_SUGGESTIONS = ['hours', 'sessions', 'tasks', 'pages', 'km', 'kg']
const TYPE_OPTIONS = (['primary', 'secondary', 'supporting'] as const).map((value) => ({ value, label: TYPE_LABELS[value] }))
const TYPE_HINTS: Record<GoalType, string> = {
  primary: 'Must be completed. A review can only finish it or carry it over.',
  secondary: 'Worth doing, and fine to drop.',
  supporting: 'Helps one of your primary or secondary goals.',
}
const MEASURE_OPTIONS = [{ value: 'number' as const, label: 'Number' }, { value: 'percentage' as const, label: 'Percentage' }, { value: 'stages' as const, label: 'Stages' }, { value: 'checklist' as const, label: 'Checklist' }]
const LONGER_OR_SAME: Record<PeriodType, readonly PeriodType[]> = { week: ['week', 'month', 'year'], month: ['month', 'year'], year: ['year'] }

const FOLLOWABLE = { week: 'monthly or yearly', month: 'yearly' } as const
/** Select items can't have an empty value. */
const NO_PARENT = 'none'

export interface GoalEditorRequest {
  goal: GoalWithProgress | null
  periodType: PeriodType
  periodStart: string
}

/** Goals that a goal in this period could follow or support. */
async function loadParentCandidates(periodType: PeriodType, periodStart: string, linkedId: string | null): Promise<Goal[]> {
  const days = [startOfLocalDay(periodStart), startOfLocalDay(periodLastDay(periodType, periodStart))]
  const periods = new Map<string, [PeriodType, string]>()
  for (const day of days) {
    for (const type of LONGER_OR_SAME[periodType]) {
      const start = periodStartFor(type, day)
      periods.set(`${type}:${start}`, [type, start])
    }
  }
  const lists = await Promise.all([...periods.values()].map(([type, start]) => window.dayplan.listPeriodGoals(type, start)))
  // A reviewed goal can't be newly chosen, but an existing link to one is kept.
  return lists.flat().filter((goal) => goal.type !== 'supporting' && (goal.reviewedAt === null || goal.id === linkedId))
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
  const [type, setType] = useState<GoalType>(goal?.type ?? 'secondary')
  const [measure, setMeasure] = useState<GoalMeasure>(goal?.measure ?? 'number')
  const [target, setTarget] = useState(goal?.measure === 'number' ? String(goal.targetValue) : '')
  const [unit, setUnit] = useState(goal?.measure === 'number' ? goal.unit : '')
  const [stagesText, setStagesText] = useState(goal?.stages?.map((stage) => stage.name).join(', ') ?? '')
  const [stageDates, setStageDates] = useState<Record<string, string>>(() => Object.fromEntries(goal?.stages?.flatMap((stage) => stage.date ? [[stage.name, stage.date]] : []) ?? []))
  const [rows, setRows] = useState(() => checklistRows(goal?.checklist))
  const [deadline, setDeadline] = useState(goal?.deadline ?? periodLastDay(request.periodType, request.periodStart))
  const [parentGoalId, setParentGoalId] = useState<string | null>(goal?.parentGoalId ?? null)
  const [parents, setParents] = useState<Goal[] | null>(null)
  const [submitted, setSubmitted] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    setParents(null)
    void loadParentCandidates(periodType, periodStart, goal?.parentGoalId ?? null)
      .then((candidates) => { if (active) setParents(candidates.filter((candidate) => candidate.id !== goal?.id)) })
      .catch(() => { if (active) setParents([]) })
    return () => { active = false }
  }, [periodType, periodStart, goal?.id, goal?.parentGoalId])

  const periodChoices = useMemo(() => {
    const current = periodStartFor(periodType, new Date())
    return [...new Set([current, nextPeriodStart(periodType, current), periodStart])].sort()
  }, [periodType, periodStart])

  const hasProgress = goal !== null && goal.progress.value > 0
  const hasLinked = goal !== null && goal.linked.length > 0
  const choices = parents?.filter((parent) => canBeParent(parent, { type, periodType, periodStart })) ?? null
  const chosenParent = choices === null || choices.some((parent) => parent.id === parentGoalId) ? parentGoalId : null
  const draft: GoalDraft = {
    periodType, periodStart, title, type, measure, deadline, parentGoalId: chosenParent,
    ...(measure === 'number' ? { targetValue: parseAmount(target), unit } : {}),
    stages: measure === 'stages' ? stagesFromText(stagesText, stageDates) : null,
    checklist: measure === 'checklist' ? checklistFromRows(rows) : null,
  }
  const missingParent = type === 'supporting' && chosenParent === null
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
    if (!validation.success || missingParent || saving) return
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
  const parentItem = (parent: Goal) => <SelectItem key={parent.id} value={parent.id}><SelectItemText>{parent.title} · {periodLabel(parent.periodType, parent.periodStart)}</SelectItemText></SelectItem>

  return <>
    <DialogHeader icon={<Target size={17} />} title={goal ? 'Edit goal' : 'New goal'} description="Say what you want, and how you’ll see you’re getting there." />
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
        <div className="grid gap-1.5">
          <span className="text-xs font-medium">Type</span>
          <Segmented label="Goal type" value={type} options={hasLinked ? TYPE_OPTIONS.filter((option) => option.value !== 'supporting') : TYPE_OPTIONS} onChange={setType} className="justify-self-start" />
          <p className="text-[11px] leading-4 text-muted-foreground">{TYPE_HINTS[type]}</p>
        </div>
        {type === 'supporting' && choices !== null && (choices.length === 0
          ? <Notice tone="info">Create a primary or secondary goal for this period first.</Notice>
          : <Field label="Which goal does it support?" hint={message(submitted && missingParent ? 'Choose the goal this one supports.' : undefined)}>
            <Select value={chosenParent ?? ''} onValueChange={setParentGoalId}>
              <SelectTrigger aria-label="Supported goal"><SelectValue placeholder="Choose a goal" /></SelectTrigger>
              <SelectContent>{choices.map(parentItem)}</SelectContent>
            </Select>
          </Field>)}
        {type !== 'supporting' && periodType !== 'year' && choices !== null && <Field label="Follows (optional)" hint={choices.length === 0 ? `No ${FOLLOWABLE[periodType]} goals cover this ${periodType} yet.` : undefined}>
          <Select value={chosenParent ?? NO_PARENT} onValueChange={(value) => setParentGoalId(value === NO_PARENT ? null : value)}>
            <SelectTrigger aria-label="Goal it follows"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={NO_PARENT}><SelectItemText>None</SelectItemText></SelectItem>
              {choices.map(parentItem)}
            </SelectContent>
          </Select>
        </Field>}
        {!hasProgress && <div className="grid gap-1.5">
          <span className="text-xs font-medium">Measure by</span>
          <Segmented label="Measure by" value={measure} options={MEASURE_OPTIONS} onChange={setMeasure} className="justify-self-start" />
        </div>}
        {measure === 'number' && <div className="grid grid-cols-[120px_1fr] gap-3">
          <Field label="Target" htmlFor="goal-target" hint={message(issueFor('targetValue'))}>
            <Input id="goal-target" inputMode="decimal" placeholder="20" value={target} aria-invalid={Boolean(issueFor('targetValue'))} onChange={(event) => setTarget(event.target.value)} className="tabular" />
          </Field>
          <Field label="Unit" htmlFor="goal-unit" hint={message(issueFor('unit'))}>
            <Input id="goal-unit" maxLength={24} placeholder="hours" value={unit} aria-invalid={Boolean(issueFor('unit'))} onChange={(event) => setUnit(event.target.value)} />
          </Field>
          <div className="col-span-2 -mt-1.5 flex flex-wrap gap-1.5" role="group" aria-label="Unit suggestions">
            {UNIT_SUGGESTIONS.map((suggestion) => <button key={suggestion} type="button" aria-pressed={unit === suggestion} onClick={() => setUnit(suggestion)} className={cn('h-6 rounded-md px-2 text-[11px] font-medium transition-colors', unit === suggestion ? 'bg-primary-soft text-primary' : 'bg-secondary text-muted-foreground hover:text-foreground')}>{suggestion}</button>)}
          </div>
        </div>}
        {measure === 'percentage' && <p className="text-xs leading-5 text-muted-foreground">You update where you are, and it’s done at 100%.</p>}
        {measure === 'stages' && <StagesField text={stagesText} dates={stageDates} error={issueFor('stages')} onTextChange={setStagesText} onDatesChange={setStageDates} />}
        {measure === 'checklist' && <ChecklistField rows={rows} error={issueFor('checklist')} onChange={setRows} />}
        <Field label="Deadline" hint={message(issueFor('deadline'))}><DatePicker label="Choose goal deadline" value={deadline} onChange={setDeadline} showShortcuts={false} clearable={false} /></Field>
        {error && <Notice tone="error">{error}</Notice>}
      </div>
      {/* A long checklist scrolls behind the buttons, so saving is always in reach. */}
      <DialogFooter className="sticky bottom-0 bg-elevated">
        <Button type="button" variant="ghost" disabled={saving} onClick={onClose}>Cancel</Button>
        <Button type="submit" disabled={saving}>{saving && <LoaderCircle size={14} className="animate-spin" />}{goal ? 'Save changes' : 'Create goal'}</Button>
      </DialogFooter>
    </form>
  </>
}
