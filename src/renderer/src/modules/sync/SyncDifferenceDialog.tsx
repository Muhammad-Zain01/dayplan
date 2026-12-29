import { useCallback, useEffect, useRef, useState } from 'react'
import { CheckCircle2, ChevronRight, GitCompare, LoaderCircle, RefreshCw, Upload } from 'lucide-react'
import type { DifferenceCategory, SyncDifferenceReport, SyncTableDifference } from '../../../../shared/domain'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader } from '@/components/ui/dialog'
import { Notice } from '@/components/ui/field'
import { errorMessage } from '@/lib/errors'
import { cn } from '@/lib/utils'

const TABLE_LABELS: Record<string, string> = {
  workspaces: 'Workspaces',
  task_templates: 'Task templates',
  focus_sessions: 'Focus sessions',
  focus_intervals: 'Focus intervals',
  goals: 'Goals',
  goal_progress_entries: 'Goal progress',
  period_reviews: 'Reviews',
  period_review_items: 'Review items',
}

const CATEGORIES: ReadonlyArray<{ id: DifferenceCategory; label: string; problem?: boolean; note?: string }> = [
  { id: 'matching', label: 'Matching' },
  { id: 'waiting', label: 'Waiting', note: 'Waiting records upload with the next sync.' },
  { id: 'missing', label: 'Missing', problem: true, note: 'Missing records are only on this computer.' },
  { id: 'older', label: 'Older', problem: true, note: 'Older records have a newer version on this computer.' },
  { id: 'newer', label: 'Newer', note: 'Newer records were changed in Supabase. Goals come in with the next sync; other records are left alone.' },
  { id: 'only_remote', label: 'Extra', note: 'Extra records exist only in Supabase. Dayplan leaves them alone.' },
]

export function SyncDifferenceDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return <Dialog open={open} onOpenChange={(next) => { if (!next) onClose() }}>
    <DialogContent className="w-[min(94vw,680px)]">{open && <DifferenceReport />}</DialogContent>
  </Dialog>
}

function DifferenceReport() {
  const [report, setReport] = useState<SyncDifferenceReport | null>(null)
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const requestId = useRef(0)

  const load = useCallback(async (request: () => Promise<SyncDifferenceReport>, fallback: string): Promise<void> => {
    const current = ++requestId.current
    setBusy(true); setError(null)
    try {
      const next = await request()
      if (current === requestId.current) setReport(next)
    } catch (caught) {
      if (current === requestId.current) setError(errorMessage(caught, fallback))
    } finally {
      if (current === requestId.current) setBusy(false)
    }
  }, [])
  const check = useCallback(() => load(window.dayplan.checkSyncDifferences, 'The check could not be completed.'), [load])
  const repair = (): Promise<void> => load(window.dayplan.repairSyncDifferences, 'The records could not be uploaded.')
  useEffect(() => {
    void check()
    return () => { requestId.current += 1 }
  }, [check])

  const totals = report?.totals
  const repairable = totals ? totals.missing + totals.older : 0
  const everythingMatches = totals !== undefined && totals.waiting + repairable + totals.newer + totals.only_remote === 0

  return <>
    <DialogHeader icon={<GitCompare size={17} />} title="Check differences" description="Compares this computer with your Supabase backup." />
    <div className="px-5 pb-5 pt-3" aria-busy={busy}>
      {error && <Notice tone="error" className="mb-3">{error}</Notice>}
      {!report ? busy && <div className="flex items-center justify-center gap-2 py-10 text-[13px] text-muted-foreground"><LoaderCircle size={16} className="animate-spin" />Comparing…</div>
        : everythingMatches ? <div className="flex flex-col items-center gap-2 py-8 text-center">
          <CheckCircle2 size={28} className="text-success" />
          <div className="text-sm font-semibold">Everything matches</div>
          <p className="text-xs text-muted-foreground">{totals.matching.toLocaleString()} records are the same in both places.</p>
        </div>
          : <DifferenceTable report={report} />}
    </div>
    <DialogFooter>
      <Button variant="ghost" disabled={busy} onClick={() => void check()}>{busy ? <LoaderCircle size={14} className="animate-spin" /> : <RefreshCw size={14} />}Check again</Button>
      {repairable > 0 && <Button disabled={busy} onClick={() => void repair()}><Upload size={14} />Queue {repairable.toLocaleString()} for upload</Button>}
    </DialogFooter>
  </>
}

function DifferenceTable({ report }: { report: SyncDifferenceReport }) {
  const [openTable, setOpenTable] = useState<string | null>(null)
  const notes = CATEGORIES.filter((category) => category.note && report.totals[category.id] > 0)
  return <>
    <div className="overflow-x-auto rounded-xl border border-border">
      <table className="w-full min-w-[540px] text-xs tabular-nums">
        <thead><tr className="border-b border-border bg-muted/50 text-right text-[11px] text-muted-foreground">
          <th scope="col" className="px-3 py-2 text-left font-medium">Records</th>
          {CATEGORIES.map((category) => <th key={category.id} scope="col" className="px-2 py-2 font-medium last:pr-3">{category.label}</th>)}
        </tr></thead>
        <tbody className="divide-y divide-border">{report.tables.map((table) => <TableRows key={table.table} table={table} open={openTable === table.table} onToggle={() => setOpenTable(openTable === table.table ? null : table.table)} />)}</tbody>
      </table>
    </div>
    <ul className="mt-3 space-y-1 text-xs text-muted-foreground">{notes.map((category) => <li key={category.id}>{category.note}</li>)}</ul>
  </>
}

function TableRows({ table, open, onToggle }: { table: SyncTableDifference; open: boolean; onToggle: () => void }) {
  const samples = CATEGORIES.flatMap((category) => table.samples[category.id]?.length ? [{ ...category, ids: table.samples[category.id] ?? [] }] : [])
  const label = TABLE_LABELS[table.table] ?? table.table
  return <>
    <tr className="text-right">
      <th scope="row" className="px-3 py-2 text-left font-medium">{samples.length > 0
        ? <button type="button" aria-expanded={open} onClick={onToggle} className="-ml-1 inline-flex items-center gap-1 rounded-md px-1 hover:bg-accent"><ChevronRight size={12} className={cn('transition-transform', open && 'rotate-90')} />{label}</button>
        : label}</th>
      {CATEGORIES.map((category) => {
        const count = table.counts[category.id]
        return <td key={category.id} className={cn('px-2 py-2 last:pr-3', count === 0 ? 'text-subtle-foreground' : category.problem ? 'font-semibold text-destructive' : category.id !== 'matching' && 'font-medium text-warning')}>{count.toLocaleString()}</td>
      })}
    </tr>
    {open && samples.map((sample) => <tr key={sample.id}><td colSpan={CATEGORIES.length + 1} className="bg-muted/40 px-3 py-2">
      <div className="mb-1 text-[11px] font-medium text-muted-foreground">{sample.label}{sample.ids.length < table.counts[sample.id] && ` (first ${sample.ids.length})`}</div>
      <ul className="max-h-32 select-text overflow-y-auto font-mono text-[11px] leading-5">{sample.ids.map((id) => <li key={id}>{id}</li>)}</ul>
    </td></tr>)}
  </>
}
