import * as DialogPrimitive from '@radix-ui/react-dialog'
import { X } from 'lucide-react'
import type { ComponentProps, ReactNode } from 'react'
import { cn } from '@/lib/utils'

export const Dialog = DialogPrimitive.Root
export const DialogTrigger = DialogPrimitive.Trigger
export const DialogClose = DialogPrimitive.Close

export function DialogContent({ className, children, hideClose = false, ...props }: ComponentProps<typeof DialogPrimitive.Content> & { hideClose?: boolean }) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="dialog-backdrop fixed inset-0 z-40 bg-black/30 backdrop-blur-[3px] dark:bg-black/55" />
      <DialogPrimitive.Content className={cn('dialog-surface fixed left-1/2 top-1/2 z-50 max-h-[88vh] w-[min(94vw,560px)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl border border-border bg-elevated p-0 shadow-overlay outline-none', className)} {...props}>
        {children}
        {!hideClose && <DialogPrimitive.Close className="absolute right-3.5 top-3.5 rounded-lg p-1.5 text-muted-foreground transition hover:rotate-90 hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring" aria-label="Close dialog">
          <X size={16} />
        </DialogPrimitive.Close>}
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  )
}

export function DialogHeader({ icon, title, description }: { icon?: ReactNode; title: ReactNode; description?: ReactNode }) {
  return <div className="flex items-start gap-3 px-5 pb-1 pr-12 pt-5">
    {icon && <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">{icon}</span>}
    <div className="min-w-0">
      <DialogTitle>{title}</DialogTitle>
      {description ? <DialogDescription className="mt-1">{description}</DialogDescription> : <DialogPrimitive.Description className="sr-only">{title}</DialogPrimitive.Description>}
    </div>
  </div>
}

export function DialogFooter({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn('flex flex-wrap items-center justify-end gap-2 border-t border-border bg-muted/40 px-5 py-3', className)}>{children}</div>
}

export function DialogTitle({ className, ...props }: ComponentProps<typeof DialogPrimitive.Title>) {
  return <DialogPrimitive.Title className={cn('text-[15px] font-semibold tracking-[-0.015em]', className)} {...props} />
}

export function DialogDescription({ className, ...props }: ComponentProps<typeof DialogPrimitive.Description>) {
  return <DialogPrimitive.Description className={cn('text-[13px] leading-5 text-muted-foreground', className)} {...props} />
}
