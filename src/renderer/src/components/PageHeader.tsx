import type { ReactNode } from 'react'

export function PageHeader({ title, meta, actions }: { title: ReactNode; meta?: ReactNode; actions?: ReactNode }) {
  return <header className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
    <div className="min-w-0">
      {meta && <div className="mb-1 text-xs font-medium text-muted-foreground">{meta}</div>}
      <h1 className="text-[26px] font-semibold leading-tight tracking-[-0.035em]">{title}</h1>
    </div>
    {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
  </header>
}
