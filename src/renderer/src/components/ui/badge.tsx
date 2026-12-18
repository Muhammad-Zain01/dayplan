import type { HTMLAttributes } from 'react'
import { cn } from '@/lib/utils'

export function Badge({ className, ...props }: HTMLAttributes<HTMLSpanElement>) {
  return <span className={cn('inline-flex h-[22px] items-center gap-1 rounded-md bg-secondary px-1.5 text-[11px] font-medium text-secondary-foreground', className)} {...props} />
}
