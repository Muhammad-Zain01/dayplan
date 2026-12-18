import { cn } from '@/lib/utils'

export function Switch({ checked, onCheckedChange, disabled, label, className }: { checked: boolean; onCheckedChange: (checked: boolean) => void; disabled?: boolean; label: string; className?: string }) {
  return <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={label}
    disabled={disabled}
    onClick={() => onCheckedChange(!checked)}
    className={cn('relative inline-flex h-[22px] w-[38px] shrink-0 items-center rounded-full transition-colors duration-200 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50', checked ? 'bg-primary' : 'bg-border-strong', className)}
  >
    <span className={cn('pointer-events-none block h-[18px] w-[18px] rounded-full bg-white shadow-[0_1px_3px_rgb(0_0_0/0.25)] transition-transform duration-200 ease-[var(--ease-spring)]', checked ? 'translate-x-[18px]' : 'translate-x-[2px]')} />
  </button>
}
