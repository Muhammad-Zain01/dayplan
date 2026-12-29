import { useState } from 'react'
import { Check, Copy } from 'lucide-react'
import { Button } from './ui/button'

export function CopyButton({ text, label = 'Copy', disabled = false, variant = 'ghost', onError }: { text: string; label?: string; disabled?: boolean; variant?: 'ghost' | 'default' | 'outline'; onError: () => void }) {
  const [copied, setCopied] = useState(false)

  async function copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
    } catch {
      onError()
    }
  }

  return <Button size="sm" variant={variant} disabled={disabled} onClick={() => void copy()}>
    {copied ? <Check size={13} /> : <Copy size={13} />}{copied ? 'Copied' : label}
  </Button>
}
