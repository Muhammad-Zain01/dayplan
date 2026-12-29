import { useEffect, useRef, useState } from 'react'
import { Check, ClipboardCheck, LoaderCircle } from 'lucide-react'
import type { ReviewDraft, ReviewNextAction } from '../../../../shared/domain'
import { periodLabel, type PeriodType } from '../../../../shared/period'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader } from '@/components/ui/dialog'
import { Notice } from '@/components/ui/field'
import { Segmented } from '@/components/ui/segmented'
import { errorMessage } from '@/lib/errors'
import { cn } from '@/lib/utils'
import { GoalProgressBar } from '@/modules/goals/GoalProgressBar'
import { progressText } from '@/modules/goals/goalText'
import { PrimaryMark } from '@/modules/goals/PrimaryMark'
import type { ReviewablePeriod } from './ReviewProvider'

const TITLES: Record<PeriodType, string> = { week: 'Weekly review', month: 'Monthly review', year: 'Yearly review' }

interface Answer {
  done: boolean
  nextAction: ReviewNextAction | null
}

export function PeriodReviewDialog({ queue, onClose }: { queue: readonly ReviewablePeriod[]; onClose: () => void }) {
  const [step, setStep] = useState(0)
  useEffect(() => setStep(0), [queue])
  const period = queue[step]

  function advance(): void {
    if (step + 1 < queue.length) setStep(step + 1)
    else onClose()
  }

  return <Dialog open={period !== undefined} onOpenChange={(open) => { if (!open) onClose() }}>
    <DialogContent className="w-[min(94vw,600px)]">
      {period && <ReviewStep key={`${period.periodType}:${period.periodStart}`} period={period} step={step} stepCount={queue.length} onSaved={advance} onClose={onClose} />}
    </DialogContent>
  </Dialog>
}

function ReviewStep({ period, step, stepCount, onSaved, onClose }: { period: ReviewablePeriod; step: number; stepCount: number; onSaved: () => void; onClose: () => void }) {
  const [draft, setDraft] = useState<ReviewDraft | null>(null)
  const [answers, setAnswers] = useState<Record<string, Answer>>({})
  const [submitted, setSubmitted] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const list = useRef<HTMLUListElement>(null)

  useEffect(() => {
    let active = true
    void window.dayplan.getReviewDraft(period.periodType, period.periodStart)
      .then((next) => {
        if (!active) return
        setDraft(next)
        setAnswers(Object.fromEntries(next.goals.map(({ goal, suggestedOutcome }) => [goal.id, { done: suggestedOutcome === 'done', nextAction: null }])))
      })
      .catch((caught: unknown) => { if (active) setError(errorMessage(caught, 'The review could not be loaded.')) })
    return () => { active = false }
  }, [period.periodType, period.periodStart])

  const goals = draft?.goals ?? []
  const completed = goals.filter(({ goal }) => answers[goal.id]?.done).length
  // A primary goal can only be carried, so it never waits for a choice.
  const missingChoice = goals.filter(({ goal }) => goal.type !== 'primary' && !answers[goal.id]?.done && !answers[goal.id]?.nextAction)

  function answer(goalId: string, change: Partial<Answer>): void {
    setAnswers((current) => ({ ...current, [goalId]: { done: false, nextAction: null, ...current[goalId], ...change } }))
  }

  async function save(): Promise<void> {
    setSubmitted(true)
    setError(null)
    if (missingChoice.length > 0) {
      list.current?.querySelector(`[data-review-goal="${missingChoice[0]?.goal.id}"]`)?.scrollIntoView({ block: 'nearest' })
      return
    }
    setSaving(true)
    try {
      await window.dayplan.completeReview({
        periodType: period.periodType,
        periodStart: period.periodStart,
        items: goals.map(({ goal }) => {
          const { done, nextAction } = answers[goal.id]!
          return { goalId: goal.id, outcome: done ? 'done' : 'not_done', nextAction: done ? null : goal.type === 'primary' ? 'carry' : nextAction }
        }),
      })
      onSaved()
    } catch (caught) {
      setError(errorMessage(caught, 'The review could not be saved.'))
      setSaving(false)
    }
  }

  return <>
    <DialogHeader
      icon={<ClipboardCheck size={17} />}
      title={<>{TITLES[period.periodType]}{stepCount > 1 && <span className="ml-2 text-xs font-medium text-muted-foreground">{step + 1} of {stepCount}</span>}</>}
      description={periodLabel(period.periodType, period.periodStart)}
    />
    <div className="px-5 pb-4 pt-3">
      {draft && <p className="mb-3 text-[13px] font-medium" aria-live="polite">{completed} of {goals.length} {goals.length === 1 ? 'goal' : 'goals'} completed</p>}
      {!draft && !error && <div className="flex justify-center py-10"><LoaderCircle size={18} className="animate-spin text-muted-foreground" /></div>}
      <ul ref={list} className="grid gap-2">
        {goals.map(({ goal }) => {
          const current = answers[goal.id] ?? { done: false, nextAction: null }
          const needsChoice = submitted && goal.type !== 'primary' && !current.done && !current.nextAction
          return <li key={goal.id} data-review-goal={goal.id} className={cn('rounded-xl border p-3', needsChoice ? 'border-destructive' : 'border-border')}>
            <div className="flex items-start gap-3">
              <button
                type="button"
                role="checkbox"
                aria-checked={current.done}
                aria-label={`Done: ${goal.title}`}
                onClick={() => answer(goal.id, { done: !current.done })}
                className={cn('mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors', current.done ? 'border-primary bg-primary text-primary-foreground' : 'border-border-strong bg-card hover:border-primary')}
              >{current.done && <Check size={13} strokeWidth={3} aria-hidden="true" />}</button>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">{goal.type === 'primary' && <PrimaryMark />}<span className="min-w-0 flex-1 break-words text-[13px] font-medium">{goal.title}</span></div>
                {goal.parentTitle && <p className="truncate text-[11px] text-muted-foreground">{goal.type === 'supporting' ? 'Supports' : 'Follows'} “{goal.parentTitle}”</p>}
                <div className="mt-2 flex items-center gap-3"><GoalProgressBar goal={goal} className="flex-1" /><span className="shrink-0 text-xs tabular-nums text-muted-foreground">{progressText(goal)}</span></div>
              </div>
            </div>
            {!current.done && goal.type === 'primary' && <p className="mt-2 pl-8 text-[11px] text-muted-foreground">Primary goal, so it carries to next {period.periodType}.</p>}
            {!current.done && goal.type !== 'primary' && <div className="mt-3 flex flex-wrap items-center gap-2 pl-8">
              <Segmented<ReviewNextAction | 'none'>
                label={`What to do with ${goal.title}`}
                size="sm"
                value={current.nextAction ?? 'none'}
                onChange={(nextAction) => { if (nextAction !== 'none') answer(goal.id, { nextAction }) }}
                options={[{ value: 'carry', label: `Carry to next ${period.periodType}` }, { value: 'drop', label: 'Drop' }]}
              />
              {needsChoice && <span role="alert" className="text-[11px] text-destructive">Choose one</span>}
            </div>}
          </li>
        })}
      </ul>
      {error && <Notice tone="error" className="mt-3">{error}</Notice>}
    </div>
    <DialogFooter>
      <Button variant="ghost" disabled={saving} onClick={onClose}>Close</Button>
      <Button disabled={!draft || saving} onClick={() => void save()}>{saving && <LoaderCircle size={14} className="animate-spin" />}Save review</Button>
    </DialogFooter>
  </>
}
