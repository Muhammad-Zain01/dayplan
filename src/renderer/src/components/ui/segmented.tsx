import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { cn } from '@/lib/utils'

export interface SegmentedOption<T extends string | number> {
  value: T
  label: ReactNode
  title?: string
}

export function Segmented<T extends string | number>({ value, options, onChange, label, size = 'default', className }: {
  value: T
  options: ReadonlyArray<SegmentedOption<T>>
  onChange: (value: T) => void
  label: string
  size?: 'default' | 'sm'
  className?: string
}) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [indicator, setIndicator] = useState<{ left: number; width: number } | null>(null)
  const selectedIndex = options.findIndex((option) => option.value === value)

  useLayoutEffect(() => {
    const container = containerRef.current
    if (!container) return
    const update = (): void => {
      const button = container.querySelectorAll<HTMLButtonElement>('button')[selectedIndex]
      setIndicator(button ? { left: button.offsetLeft, width: button.offsetWidth } : null)
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(container)
    return () => observer.disconnect()
  }, [selectedIndex, options.length])

  return <div ref={containerRef} role="group" aria-label={label} className={cn('relative inline-flex shrink-0 rounded-[10px] bg-secondary p-[3px]', className)}>
    {indicator && <span aria-hidden="true" className="absolute inset-y-[3px] rounded-[7px] bg-card shadow-[0_1px_2px_rgb(0_0_0/0.08),0_0_0_0.5px_rgb(0_0_0/0.04)] transition-[left,width] duration-250 ease-[var(--ease-out-soft)] dark:bg-border-strong" style={{ left: indicator.left, width: indicator.width }} />}
    {options.map((option) => {
      const selected = option.value === value
      return <button
        key={String(option.value)}
        type="button"
        title={option.title}
        aria-pressed={selected}
        onClick={() => onChange(option.value)}
        className={cn('relative z-10 inline-flex items-center gap-1.5 rounded-[7px] font-medium transition-colors duration-150', size === 'sm' ? 'h-6 px-2.5 text-[11px]' : 'h-7 px-3 text-xs', selected ? 'text-foreground' : 'text-muted-foreground hover:text-foreground')}
      >{option.label}</button>
    })}
  </div>
}
