import * as React from 'react'
import { cn } from '@/lib/utils'

const fieldBase = 'w-full rounded-[10px] border border-input bg-card text-[13px] text-foreground shadow-[0_1px_2px_rgb(0_0_0/0.03)] outline-none transition-[border-color,box-shadow,background-color] duration-150 placeholder:text-subtle-foreground hover:border-border-strong focus-visible:border-primary focus-visible:ring-[3px] focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 aria-[invalid=true]:border-destructive aria-[invalid=true]:ring-destructive/20'

export const Input = React.forwardRef<HTMLInputElement, React.ComponentProps<'input'>>(
  ({ className, type, ...props }, ref) => (
    <input ref={ref} type={type} className={cn(fieldBase, 'flex h-9 px-3', className)} {...props} />
  ),
)
Input.displayName = 'Input'

export const Textarea = React.forwardRef<HTMLTextAreaElement, React.ComponentProps<'textarea'>>(
  ({ className, ...props }, ref) => (
    <textarea ref={ref} className={cn(fieldBase, 'flex min-h-20 resize-y px-3 py-2 leading-5', className)} {...props} />
  ),
)
Textarea.displayName = 'Textarea'
