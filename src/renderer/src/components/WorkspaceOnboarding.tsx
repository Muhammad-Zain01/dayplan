import { useState } from 'react'
import { ArrowLeft, ArrowRight, Check, CheckCircle2, LoaderCircle, ShieldCheck } from 'lucide-react'
import dayplanMarkDark from '../../../../assets/branding/dayplan-mark-dark.svg'
import dayplanMarkLight from '../../../../assets/branding/dayplan-mark-light.svg'
import type { FocusTimerPreferences, WorkspaceSetupStatus } from '../../../shared/domain'
import { Button } from './ui/button'
import { Card } from './ui/card'
import { Field, Notice } from './ui/field'
import { Input } from './ui/input'
import { MinutesInput } from './MinutesInput'
import { cn } from '@/lib/utils'

const STEPS = ['Profile', 'Todoist', 'Focus']

export function WorkspaceOnboarding({ setup, onComplete }: {
  setup: WorkspaceSetupStatus
  onComplete: () => Promise<void>
}) {
  const [step, setStep] = useState(() => !setup.ownerProfile.displayName ? 0 : setup.activeWorkspace.todoistConfigured ? 2 : 1)
  const [ownerName, setOwnerName] = useState(setup.ownerProfile.displayName ?? '')
  const [workspaceName, setWorkspaceName] = useState(setup.activeWorkspace.name || 'Personal')
  const [token, setToken] = useState('')
  const [focusMinutes, setFocusMinutes] = useState('30')
  const [breakMinutes, setBreakMinutes] = useState('5')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function saveIdentity(): Promise<void> {
    const normalizedOwnerName = ownerName.trim()
    const normalizedWorkspaceName = workspaceName.trim()
    if (!normalizedOwnerName || normalizedOwnerName.length > 80) throw new Error('Your name must be 1 to 80 characters.')
    if (!normalizedWorkspaceName || normalizedWorkspaceName.length > 80) throw new Error('Workspace name must be 1 to 80 characters.')
    await window.dayplan.saveInitialIdentity(normalizedOwnerName, normalizedWorkspaceName)
  }

  async function continueFromIdentity(): Promise<void> {
    setBusy(true)
    setError(null)
    try {
      await saveIdentity()
      setStep(1)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Your profile could not be saved.')
    } finally {
      setBusy(false)
    }
  }

  async function connectTodoist(): Promise<void> {
    setBusy(true)
    setError(null)
    try {
      if (!token.trim()) throw new Error('Paste your Todoist API token, or choose Connect later.')
      await window.dayplan.testTodoistConnection(token.trim())
      await window.dayplan.saveTodoistToken(token.trim())
      setStep(2)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Dayplan could not connect to Todoist.')
    } finally {
      setBusy(false)
    }
  }

  async function finish(): Promise<void> {
    setBusy(true)
    setError(null)
    try {
      const preferences: FocusTimerPreferences = {
        focusMinutes: Number(focusMinutes),
        breakMinutes: Number(breakMinutes),
      }
      if (!Number.isInteger(preferences.focusMinutes) || preferences.focusMinutes < 1 || preferences.focusMinutes > 240
        || !Number.isInteger(preferences.breakMinutes) || preferences.breakMinutes < 1 || preferences.breakMinutes > 120) {
        throw new Error('Focus time must be 1–240 minutes and break time 1–120 minutes.')
      }
      await window.dayplan.setFocusTimerPreferences(preferences)
      await window.dayplan.completeInitialSetup()
      await onComplete()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Setup could not be completed.')
    } finally {
      setBusy(false)
    }
  }

  return <main className="relative grid min-h-screen place-items-center overflow-hidden bg-background px-5 py-10 text-foreground">
    <div aria-hidden="true" className="pointer-events-none absolute left-1/2 top-0 h-[420px] w-[720px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary opacity-[0.08] blur-3xl" />
    <div className="animate-rise relative w-full max-w-[440px]">
      <div className="mb-8 flex flex-col items-center text-center">
        <img src={dayplanMarkLight} alt="" className="h-11 w-11 dark:hidden" />
        <img src={dayplanMarkDark} alt="" className="hidden h-11 w-11 dark:block" />
        <h1 className="mt-4 text-2xl font-semibold tracking-[-0.035em]">Welcome to Dayplan</h1>
      </div>
      <ol className="mb-4 flex items-center justify-center gap-2" aria-label={`Setup step ${step + 1} of 3`}>
        {STEPS.map((label, index) => <li key={label} className="flex items-center gap-2">
          <span className={cn('flex h-6 items-center gap-1.5 rounded-full px-2.5 text-[11px] font-medium transition-colors duration-300', index === step ? 'bg-foreground text-background' : index < step ? 'bg-primary-soft text-primary' : 'bg-secondary text-muted-foreground')}>
            {index < step ? <Check size={11} strokeWidth={3} /> : <span className="tabular">{index + 1}</span>}{label}
          </span>
          {index < STEPS.length - 1 && <span className={cn('h-px w-5 transition-colors duration-300', index < step ? 'bg-primary' : 'bg-border')} />}
        </li>)}
      </ol>
      <Card className="shadow-raised">
        <div key={step} className="animate-rise grid gap-4 p-5">
          {step === 0 && <>
            <Field label="Your name" htmlFor="onboarding-owner"><Input id="onboarding-owner" autoFocus maxLength={80} value={ownerName} onChange={(event) => setOwnerName(event.target.value)} placeholder="How Dayplan greets you" /></Field>
            <Field label="First workspace" htmlFor="onboarding-workspace" hint="Your profile is shared across workspaces. Everything stays on this device."><Input id="onboarding-workspace" maxLength={80} value={workspaceName} onChange={(event) => setWorkspaceName(event.target.value)} placeholder="Personal" /></Field>
          </>}
          {step === 1 && <Field label="Todoist API token" htmlFor="onboarding-token" hint="Todoist → Settings → Integrations → Developer. Tested before saving and stored in Dayplan’s local database.">
            <Input id="onboarding-token" autoFocus type="password" autoComplete="off" value={token} onChange={(event) => setToken(event.target.value)} placeholder="Paste your token" />
          </Field>}
          {step === 2 && <div className="grid grid-cols-2 gap-3">
            <Field label="Focus" htmlFor="onboarding-focus"><MinutesInput id="onboarding-focus" autoFocus min={1} max={240} value={focusMinutes} onChange={setFocusMinutes} /></Field>
            <Field label="Break" htmlFor="onboarding-break"><MinutesInput id="onboarding-break" min={1} max={120} value={breakMinutes} onChange={setBreakMinutes} /></Field>
          </div>}
          {error && <Notice tone="error">{error}</Notice>}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-muted/40 px-5 py-3">
          {step === 0 ? <span /> : <Button variant="ghost" disabled={busy} onClick={() => { setError(null); setStep(step - 1) }}><ArrowLeft size={14} />Back</Button>}
          {step === 0 && <Button disabled={busy} onClick={() => void continueFromIdentity()}>{busy && <LoaderCircle size={14} className="animate-spin" />}Continue<ArrowRight size={14} /></Button>}
          {step === 1 && <div className="flex flex-wrap gap-2"><Button variant="ghost" disabled={busy} onClick={() => { setError(null); setToken(''); setStep(2) }}>Later</Button><Button disabled={busy || !token.trim()} onClick={() => void connectTodoist()}>{busy ? <LoaderCircle size={14} className="animate-spin" /> : <ShieldCheck size={14} />}{busy ? 'Testing…' : 'Connect'}</Button></div>}
          {step === 2 && <Button disabled={busy} onClick={() => void finish()}>{busy ? <LoaderCircle size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}{busy ? 'Finishing…' : 'Finish'}</Button>}
        </div>
      </Card>
    </div>
  </main>
}
