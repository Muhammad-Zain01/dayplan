import { useState } from 'react'
import { CalendarPlus } from 'lucide-react'
import type { GoalStage } from '../../../../shared/goalKinds'
import { DatePicker } from '@/components/DatePicker'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'

/** Turns "A1, A2, B1" into stages, with the dates chosen for those names. */
export function stagesFromText(text: string, dates: Record<string, string>): GoalStage[] {
  return text.split(',').map((name) => name.trim()).filter(Boolean)
    .map((name, index) => ({ name, date: index > 0 ? dates[name] || null : null }))
}

export function StagesField({ text, dates, error, onTextChange, onDatesChange }: {
  text: string
  dates: Record<string, string>
  error: string | undefined
  onTextChange: (text: string) => void
  onDatesChange: (dates: Record<string, string>) => void
}) {
  const [showDates, setShowDates] = useState(() => Object.keys(dates).length > 0)
  const later = stagesFromText(text, dates).slice(1)

  return <div className="grid gap-2">
    <Field label="Stages, in order" htmlFor="goal-stages" hint={error ? <span role="alert" className="text-destructive">{error}</span> : 'Separate with commas. The first is where you are now, the last is your goal.'}>
      <Input id="goal-stages" placeholder="A1, A2, B1, B2" value={text} aria-invalid={Boolean(error)} onChange={(event) => onTextChange(event.target.value)} />
    </Field>
    {later.length > 0 && (showDates
      ? <ul className="grid max-h-44 gap-1.5 overflow-y-auto">{later.map((stage, index) => <li key={`${index}:${stage.name}`} className="grid grid-cols-[1fr_190px] items-center gap-3">
        <span className="min-w-0 truncate text-xs">Reach <strong className="font-semibold">{stage.name}</strong> by</span>
        <DatePicker label={`Date for ${stage.name}`} value={dates[stage.name] ?? ''} onChange={(date) => onDatesChange({ ...dates, [stage.name]: date })} showShortcuts={false} />
      </li>)}</ul>
      : <Button type="button" size="sm" variant="ghost" className="justify-self-start" onClick={() => setShowDates(true)}><CalendarPlus size={13} />Add dates (optional)</Button>)}
  </div>
}
