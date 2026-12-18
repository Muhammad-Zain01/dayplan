import { useEffect, useState } from 'react'
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight, Sun } from 'lucide-react'
import { cn } from '@/lib/utils'
import { formatRelativeDay } from '@/lib/format'
import { Button } from './ui/button'
import { Popover, PopoverContent, PopoverTrigger } from './ui/popover'

interface DatePickerProps {
  value: string
  onChange: (value: string) => void
  variant?: 'field' | 'compact' | 'chip'
  side?: 'top' | 'bottom'
  showShortcuts?: boolean
  /** Accessible name of the field. */
  label?: string
  clearable?: boolean
}

function dateKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function parseDateKey(value: string): Date | undefined {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return undefined
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const date = new Date(year, month - 1, day)
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day ? date : undefined
}

function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days)
}

const weekdays = Array.from({ length: 7 }, (_, day) =>
  new Intl.DateTimeFormat(undefined, { weekday: 'narrow' }).format(new Date(2024, 0, 7 + day)),
)

export function DatePicker({ value, onChange, variant = 'field', side = 'top', showShortcuts = true, label = 'Choose due date', clearable = true }: DatePickerProps) {
  const selectedDate = parseDateKey(value)
  const [open, setOpen] = useState(false)
  const [visibleMonth, setVisibleMonth] = useState(() => {
    const initial = selectedDate ?? new Date()
    return new Date(initial.getFullYear(), initial.getMonth(), 1)
  })
  const today = new Date()
  const todayDate = new Date(today.getFullYear(), today.getMonth(), today.getDate())
  const tomorrow = addDays(todayDate, 1)
  const weekend = addDays(todayDate, (6 - todayDate.getDay() + 7) % 7)
  const daysUntilMonday = (8 - todayDate.getDay()) % 7 || 7
  const nextWeek = addDays(todayDate, daysUntilMonday)

  useEffect(() => {
    const date = parseDateKey(value) ?? new Date()
    setVisibleMonth(new Date(date.getFullYear(), date.getMonth(), 1))
  }, [value])

  const monthStart = new Date(visibleMonth.getFullYear(), visibleMonth.getMonth(), 1)
  const gridStart = addDays(monthStart, -monthStart.getDay())
  const daysInMonth = new Date(visibleMonth.getFullYear(), visibleMonth.getMonth() + 1, 0).getDate()
  const weekCount = Math.ceil((monthStart.getDay() + daysInMonth) / 7)
  const days = Array.from({ length: weekCount * 7 }, (_, index) => addDays(gridStart, index))
  const monthLabel = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' }).format(visibleMonth)
  const selectedLabel = selectedDate
    ? new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric' }).format(selectedDate)
    : 'No date selected'

  function choose(date: Date): void {
    onChange(dateKey(date))
    setOpen(false)
  }

  function shortcut(label: string, date: Date, icon?: typeof Sun) {
    const Icon = icon
    const isSelected = value === dateKey(date)
    return <button key={label} type="button" aria-pressed={isSelected} onClick={() => choose(date)} className={cn('flex h-8 items-center gap-2 rounded-lg px-2 text-xs font-medium transition-colors', isSelected ? 'bg-primary-soft text-primary' : 'text-foreground hover:bg-accent')}>
      {Icon && <Icon size={13} className={isSelected ? '' : 'text-muted-foreground'} />}{label}
    </button>
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" aria-label={label} aria-haspopup="dialog" aria-expanded={open} className={cn(
          'group flex items-center text-left outline-none transition-[border-color,box-shadow,background-color] duration-150 focus-visible:ring-[3px] focus-visible:ring-ring',
          variant === 'field' && 'h-9 w-full gap-2 rounded-[10px] border border-input bg-card px-3 text-[13px] shadow-[0_1px_2px_rgb(0_0_0/0.03)] hover:border-border-strong data-[state=open]:border-primary',
          variant === 'compact' && 'h-8 gap-1.5 rounded-lg border border-border bg-card px-2.5 text-xs shadow-card hover:border-border-strong data-[state=open]:border-primary',
          variant === 'chip' && cn('h-7 gap-1.5 rounded-lg border px-2 text-xs font-medium hover:bg-accent', selectedDate ? 'border-primary/25 bg-primary-soft text-primary hover:bg-primary-soft' : 'border-border text-muted-foreground'),
        )}>
          <CalendarDays size={variant === 'field' ? 15 : 13} className={cn('shrink-0', selectedDate && variant === 'chip' ? '' : 'text-muted-foreground')} />
          <span className={cn('flex-1 whitespace-nowrap', !selectedDate && variant !== 'chip' && 'text-subtle-foreground')}>{selectedDate ? (variant === 'field' ? new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' }).format(selectedDate) : formatRelativeDay(value)) : variant === 'chip' ? 'Due date' : 'Pick a date'}</span>
          {variant !== 'chip' && <ChevronDown size={13} className="shrink-0 text-muted-foreground transition-transform duration-200 group-data-[state=open]:rotate-180" />}
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" side={side} collisionPadding={10} className="calendar-popover-scroll max-h-[min(78vh,440px,var(--radix-popover-content-available-height))] w-[292px] overflow-y-auto p-2.5">
        {showShortcuts && <>
          <div className="grid grid-cols-2 gap-0.5">
            {shortcut('Today', todayDate, Sun)}
            {shortcut('Tomorrow', tomorrow, ChevronRight)}
            {shortcut('Weekend', weekend, CalendarDays)}
            {shortcut('Next week', nextWeek, CalendarDays)}
          </div>
          <div className="my-2 h-px bg-border" />
        </>}
        <div className="mb-1 flex h-8 items-center justify-between">
          <Button type="button" variant="ghost" size="icon" className="h-7 w-7" aria-label="Previous month" onClick={() => setVisibleMonth(new Date(visibleMonth.getFullYear(), visibleMonth.getMonth() - 1, 1))}><ChevronLeft size={16} /></Button>
          <div className="text-[13px] font-semibold">{monthLabel}</div>
          <Button type="button" variant="ghost" size="icon" className="h-7 w-7" aria-label="Next month" onClick={() => setVisibleMonth(new Date(visibleMonth.getFullYear(), visibleMonth.getMonth() + 1, 1))}><ChevronRight size={16} /></Button>
        </div>
        <div className="grid grid-cols-7 text-center">
          {weekdays.map((weekday, index) => <div key={`${weekday}-${index}`} className="flex h-7 items-center justify-center text-[10px] font-medium text-subtle-foreground">{weekday}</div>)}
          {days.map((day) => {
            const key = dateKey(day)
            const selected = key === value
            const isToday = key === dateKey(todayDate)
            const inMonth = day.getMonth() === visibleMonth.getMonth()
            return <button key={key} type="button" aria-label={new Intl.DateTimeFormat(undefined, { dateStyle: 'full' }).format(day)} aria-pressed={selected} onClick={() => choose(day)} className={cn('relative mx-auto flex h-8 w-8 items-center justify-center rounded-lg text-xs tabular-nums transition-[background-color,transform] duration-150 active:scale-90 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring', selected ? 'bg-primary font-semibold text-primary-foreground shadow-sm' : 'text-foreground hover:bg-accent', !inMonth && !selected && 'text-subtle-foreground/60', isToday && !selected && 'font-semibold text-primary after:absolute after:bottom-1 after:h-1 after:w-1 after:rounded-full after:bg-primary')}>
              {day.getDate()}
            </button>
          })}
        </div>
        <div className="mt-2 flex items-center justify-between border-t border-border px-1 pt-2">
          <span className="truncate text-[11px] text-muted-foreground">{selectedLabel}</span>
          {clearable && value && <button type="button" className="ml-3 shrink-0 text-xs font-medium text-muted-foreground hover:text-foreground" onClick={() => { onChange(''); setOpen(false) }}>Clear</button>}
        </div>
      </PopoverContent>
    </Popover>
  )
}
