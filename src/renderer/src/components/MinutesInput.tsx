import { Minus, Plus } from 'lucide-react'

export function MinutesInput({ id, value, onChange, min, max, autoFocus }: { id: string; value: string; onChange: (value: string) => void; min: number; max: number; autoFocus?: boolean }) {
  const step = (delta: number): void => {
    const current = Number(value)
    const base = Number.isFinite(current) ? current : min
    onChange(String(Math.min(max, Math.max(min, Math.round(base) + delta))))
  }
  return <div className="flex h-9 items-center rounded-[10px] border border-input bg-card shadow-[0_1px_2px_rgb(0_0_0/0.03)] transition-[border-color,box-shadow] focus-within:border-primary focus-within:ring-[3px] focus-within:ring-ring hover:border-border-strong">
    <button type="button" tabIndex={-1} aria-label="Decrease" onClick={() => step(-5)} className="flex h-full w-8 items-center justify-center rounded-l-[10px] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground active:scale-90"><Minus size={13} /></button>
    <input id={id} type="number" inputMode="numeric" min={min} max={max} step={1} autoFocus={autoFocus} value={value} onChange={(event) => onChange(event.target.value)} className="tabular h-full w-full min-w-0 bg-transparent text-center text-[13px] font-medium outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none" />
    <span className="pr-1 text-[11px] text-subtle-foreground">min</span>
    <button type="button" tabIndex={-1} aria-label="Increase" onClick={() => step(5)} className="flex h-full w-8 items-center justify-center rounded-r-[10px] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground active:scale-90"><Plus size={13} /></button>
  </div>
}
