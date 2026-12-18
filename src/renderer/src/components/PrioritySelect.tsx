import { Flag } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Select, SelectContent, SelectItem, SelectItemText, SelectTrigger, SelectValue } from './ui/select'

const priorityOptions = [
  { value: 4, label: 'P1', name: 'Urgent', color: 'text-priority-1', surface: 'border-priority-1/25 bg-priority-1/8' },
  { value: 3, label: 'P2', name: 'High', color: 'text-priority-2', surface: 'border-priority-2/25 bg-priority-2/8' },
  { value: 2, label: 'P3', name: 'Medium', color: 'text-priority-3', surface: 'border-priority-3/25 bg-priority-3/8' },
]
const normalPriority = { value: 1, label: 'P4', name: 'Normal', color: 'text-priority-4', surface: 'border-border bg-card' }

export function PrioritySelect({ value, onChange, ariaLabel = 'Priority', disabled = false, variant = 'field' }: {
  value: number
  onChange: (priority: number) => void
  ariaLabel?: string
  disabled?: boolean
  variant?: 'field' | 'chip'
}) {
  const selected = priorityOptions.find((option) => option.value === value) ?? normalPriority

  return <Select value={String(value)} onValueChange={(next) => onChange(Number(next))} disabled={disabled}>
    <SelectTrigger aria-label={ariaLabel} className={cn(
      'w-auto shrink-0 justify-start gap-2 font-medium', selected.surface,
      variant === 'field' ? 'min-w-[142px] px-2.5 [&>svg:last-child]:ml-auto' : 'h-7 gap-1.5 rounded-lg px-2 text-xs shadow-none hover:bg-accent [&>svg:last-child]:hidden',
    )}>
      <Flag size={13} aria-hidden="true" className={selected.color} fill="currentColor" fillOpacity={value > 1 ? 0.2 : 0} />
      <SelectValue />
    </SelectTrigger>
    <SelectContent align="end" className="min-w-[192px]">
      {[...priorityOptions, normalPriority].map((option) => <SelectItem key={option.value} value={String(option.value)}>
        <Flag size={14} aria-hidden="true" className={option.color} fill="currentColor" fillOpacity={option.value > 1 ? 0.2 : 0} />
        <SelectItemText>{option.label} · {option.name}</SelectItemText>
      </SelectItem>)}
    </SelectContent>
  </Select>
}

export function PriorityIndicator({ priority }: { priority: number }) {
  const option = priorityOptions.find((item) => item.value === priority) ?? normalPriority
  return <span className={cn('inline-flex shrink-0 items-center gap-1 text-[10px] font-medium', option.color)} aria-label={`${option.label} ${option.name}`} title={`${option.label} · ${option.name}`}>
    <Flag size={11} aria-hidden="true" fill="currentColor" fillOpacity={priority > 1 ? 0.2 : 0} />{option.label}
  </span>
}
