import { useState, type FormEvent } from 'react'
import { GitCompare, LoaderCircle, LogOut, RefreshCw, ShieldCheck } from 'lucide-react'
import { SettingsRow, SettingsSection, StatusPill } from '@/components/SettingsSection'
import { Button } from '@/components/ui/button'
import { useConfirm } from '@/components/ui/confirm'
import { Notice } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { errorMessage } from '@/lib/errors'
import { SyncDifferenceDialog } from './SyncDifferenceDialog'
import { useSyncStatus } from './SyncStatusContext'
import { syncText, useNow } from './syncText'

export const SYNC_SETTINGS_ID = 'settings-sync'

export function SupabaseSyncCard() {
  const confirm = useConfirm()
  const now = useNow()
  const { connection, status, setConnection } = useSyncStatus()
  const [replacing, setReplacing] = useState(false)
  const [busy, setBusy] = useState<'test' | 'other' | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [comparing, setComparing] = useState(false)
  const configured = connection?.configured ?? false

  async function attempt(kind: 'test' | 'other', work: () => Promise<void>, fallback: string): Promise<void> {
    setBusy(kind); setError(null); setNotice(null)
    try { await work() }
    catch (caught) { setError(errorMessage(caught, fallback)) }
    finally { setBusy(null) }
  }

  const test = () => attempt('test', async () => {
    setConnection(await window.dayplan.testSupabaseConnection())
    setNotice('Connected to Supabase.')
  }, 'Could not connect to Supabase.')
  const syncNow = () => attempt('other', async () => { await window.dayplan.syncNow() }, 'Syncing could not start.')
  const uploadHere = () => attempt('other', async () => { await window.dayplan.confirmProjectUpload() }, 'The upload could not start.')
  const forget = () => attempt('other', async () => { setConnection(await window.dayplan.disconnectSupabase()) }, 'Supabase could not be disconnected.')

  async function disconnect(): Promise<void> {
    const accepted = await confirm({ title: 'Disconnect Supabase?', description: 'Automatic backup stops. Your data on this computer and in Supabase stays as it is.', confirmLabel: 'Disconnect' })
    if (accepted) await forget()
  }

  const syncing = status?.state === 'syncing'
  return <SettingsSection id={SYNC_SETTINGS_ID} title="Backup and sync" description="Goals sync both ways with your own Supabase project. Everything else is copied there." badge={<StatusPill on={configured && status?.state !== 'error' && status?.state !== 'needs_confirmation'} onLabel="Connected" offLabel={configured ? 'Needs attention' : 'Not connected'} />}>
    {(!configured || replacing) && <ConnectionForm
      replacing={configured}
      onCancel={() => setReplacing(false)}
      onSaved={(next) => { setConnection(next); setReplacing(false); setError(null); setNotice(null) }}
    />}

    {configured && connection && <>
      <SettingsRow label="Supabase project" description={<span className="break-all">{connection.host} · {connection.database}</span>}>
        {!replacing && <Button size="sm" variant="ghost" onClick={() => setReplacing(true)}>Change</Button>}
      </SettingsRow>
      {status?.state === 'needs_confirmation' ? <div className="grid gap-3 px-5 py-4" role="alertdialog" aria-label="This project already has a Dayplan backup">
        <div>
          <div className="text-[13px] font-medium">This project already has a Dayplan backup</div>
          <p className="mt-0.5 text-xs leading-5 text-muted-foreground">It came from another computer or an earlier setup. Nothing has been uploaded. Uploading adds your data to it and never replaces anything newer.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" disabled={busy !== null} onClick={() => void uploadHere()}>Upload everything to this project</Button>
          <Button size="sm" variant="ghost" disabled={busy !== null} onClick={() => void forget()}>Cancel and disconnect</Button>
        </div>
      </div> : <>
        <SettingsRow label="Status" description={<span role="status" data-sync-status>{status ? syncText(status, now) : 'Checking…'}</span>}>
          <Button size="sm" variant="outline" disabled={syncing || busy !== null} onClick={() => void syncNow()}>{syncing ? <LoaderCircle size={13} className="animate-spin" /> : <RefreshCw size={13} />}{syncing ? 'Syncing…' : 'Sync now'}</Button>
        </SettingsRow>
        {status?.state === 'error' && status.error && <div className="px-5 py-3"><Notice tone="error" className="items-center justify-between"><span>{status.error.message}</span><Button size="sm" variant="outline" className="shrink-0" disabled={busy !== null} onClick={() => void syncNow()}>Try again</Button></Notice></div>}
        {status && status.lastRun !== null && status.lastRun.conflicts > 0 && <div className="px-5 py-3"><Notice tone="warning">{status.lastRun.conflicts === 1 ? '1 record is' : `${status.lastRun.conflicts} records are`} newer in Supabase and {status.lastRun.conflicts === 1 ? 'was' : 'were'} left alone. Check differences to see which.</Notice></div>}
        {status && status.lastRun !== null && status.lastRun.unreadableGoals > 0 && <div className="px-5 py-3"><Notice tone="warning">{status.lastRun.unreadableGoals === 1 ? '1 goal record' : `${status.lastRun.unreadableGoals} goal records`} in Supabase can’t be used, for example because a date or number is wrong. Fix {status.lastRun.unreadableGoals === 1 ? 'it' : 'them'} there, then sync again.</Notice></div>}
      </>}
      {status?.state !== 'needs_confirmation' && <div className="flex flex-wrap items-center gap-2 px-5 py-3">
        <Button size="sm" variant="outline" disabled={syncing} onClick={() => setComparing(true)}><GitCompare size={13} />Check differences</Button>
        <Button size="sm" variant="outline" disabled={busy !== null} onClick={() => void test()}>{busy === 'test' ? <LoaderCircle size={13} className="animate-spin" /> : <ShieldCheck size={13} />}Test connection</Button>
        <Button size="sm" variant="ghost" className="hover:bg-destructive-soft hover:text-destructive" disabled={busy !== null} onClick={() => void disconnect()}><LogOut size={13} />Disconnect</Button>
      </div>}
    </>}
    {(notice || error) && <div className="px-5 py-3"><Notice tone={error ? 'error' : 'success'}>{error ?? notice}</Notice></div>}
    <SyncDifferenceDialog open={comparing} onClose={() => setComparing(false)} />
  </SettingsSection>
}

function ConnectionForm({ replacing, onSaved, onCancel }: { replacing: boolean; onSaved: (connection: Awaited<ReturnType<typeof window.dayplan.saveSupabaseConnection>>) => void; onCancel: () => void }) {
  const [connectionString, setConnectionString] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function save(event: FormEvent): Promise<void> {
    event.preventDefault()
    if (!connectionString.trim()) return
    setSaving(true); setError(null)
    try {
      const next = await window.dayplan.saveSupabaseConnection(connectionString)
      setConnectionString('')
      onSaved(next)
    } catch (caught) {
      setError(errorMessage(caught, 'The connection string could not be saved.'))
    } finally {
      setSaving(false)
    }
  }

  return <SettingsRow stacked label={replacing ? 'New connection string' : 'Connection string'} description="In Supabase choose Connect, then copy the Session pooler string and put in your database password. It’s stored only in this computer’s local database.">
    <form className="flex flex-col gap-2 sm:flex-row" onSubmit={(event) => void save(event)}>
      <Input aria-label="Supabase connection string" type="password" autoComplete="off" spellCheck={false} maxLength={2048} placeholder="postgresql://postgres.…@….pooler.supabase.com:5432/postgres" value={connectionString} aria-invalid={error !== null} onChange={(event) => setConnectionString(event.target.value)} />
      <Button type="submit" disabled={saving || !connectionString.trim()}>{saving && <LoaderCircle size={14} className="animate-spin" />}Save and connect</Button>
      {replacing && <Button type="button" variant="ghost" onClick={onCancel}>Cancel</Button>}
    </form>
    {error && <Notice tone="error">{error}</Notice>}
    {!replacing && <p className="text-xs leading-5 text-muted-foreground">Uploads workspaces, focus history, goals, reviews, and task templates. Your Todoist token and tasks are never uploaded.</p>}
  </SettingsRow>
}
