import { useEffect, useState } from 'react'
import type { SyncStatus } from '../../../../shared/domain'

export type SyncTone = 'ok' | 'busy' | 'waiting' | 'problem'

/** Re-renders now and then so "3 min ago" stays true. */
export function useNow(intervalMs = 20_000): Date {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), intervalMs)
    return () => clearInterval(timer)
  }, [intervalMs])
  return now
}

export function formatAgo(value: string, now: Date): string {
  const minutes = Math.floor((now.getTime() - new Date(value).getTime()) / 60_000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours} h ago`
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(value))
}

const goals = (count: number): string => `${count} ${count === 1 ? 'goal' : 'goals'}`
const changes = (count: number): string => `${count} ${count === 1 ? 'change' : 'changes'}`

export function syncTone(status: SyncStatus): SyncTone {
  if (status.state === 'error' || status.state === 'needs_confirmation') return 'problem'
  if (status.state === 'syncing') return 'busy'
  return status.state === 'offline' || status.pendingChanges > 0 || !status.lastSuccessAt ? 'waiting' : 'ok'
}

export function shortSyncText(status: SyncStatus): string {
  switch (status.state) {
    case 'syncing': return 'Syncing…'
    case 'offline': return 'Offline'
    case 'error': return 'Backup problem'
    case 'needs_confirmation': return 'Backup needs you'
    default: return status.goalConflicts > 0 ? `${goals(status.goalConflicts)} to check` : status.pendingChanges > 0 ? `${changes(status.pendingChanges)} waiting` : status.lastSuccessAt ? 'Backed up' : 'Backup starting'
  }
}

export function syncText(status: SyncStatus, now: Date): string {
  const last = status.lastSuccessAt ? `Last synced ${formatAgo(status.lastSuccessAt, now)}` : 'Not synced yet'
  const waiting = status.goalConflicts > 0 ? `${goals(status.goalConflicts)} to check` : status.pendingChanges > 0 ? `${changes(status.pendingChanges)} waiting` : ''
  switch (status.state) {
    case 'syncing': return waiting ? `Syncing… ${waiting}` : 'Syncing…'
    case 'offline': return 'Offline. Changes will upload when you’re back online.'
    case 'needs_confirmation': return 'Waiting for your answer'
    default: return [last, waiting].filter(Boolean).join(' · ')
  }
}
