import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react'
import { TriangleAlert } from 'lucide-react'
import { Button } from './button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from './dialog'

export interface ConfirmRequest {
  title: string
  description: string
  confirmLabel: string
  destructive?: boolean
}

type Confirm = (request: ConfirmRequest) => Promise<boolean>

const ConfirmContext = createContext<Confirm | null>(null)

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [request, setRequest] = useState<ConfirmRequest | null>(null)
  const resolver = useRef<((accepted: boolean) => void) | null>(null)

  const confirm = useCallback<Confirm>((next) => new Promise<boolean>((resolve) => {
    resolver.current?.(false)
    resolver.current = resolve
    setRequest(next)
  }), [])

  function settle(accepted: boolean): void {
    resolver.current?.(accepted)
    resolver.current = null
    setRequest(null)
  }

  return <ConfirmContext.Provider value={confirm}>
    {children}
    <Dialog open={request !== null} onOpenChange={(open) => { if (!open) settle(false) }}>
      <DialogContent hideClose className="w-[min(92vw,400px)]">
        {request && <>
          <div className="flex gap-3 px-5 pb-4 pt-5">
            {request.destructive && <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-destructive-soft text-destructive"><TriangleAlert size={17} /></span>}
            <div>
              <DialogTitle>{request.title}</DialogTitle>
              <DialogDescription className="mt-1">{request.description}</DialogDescription>
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => settle(false)}>Cancel</Button>
            <Button autoFocus variant={request.destructive ? 'destructive' : 'default'} onClick={() => settle(true)}>{request.confirmLabel}</Button>
          </DialogFooter>
        </>}
      </DialogContent>
    </Dialog>
  </ConfirmContext.Provider>
}

export function useConfirm(): Confirm {
  const confirm = useContext(ConfirmContext)
  if (!confirm) throw new Error('useConfirm must be used inside ConfirmProvider.')
  return confirm
}
