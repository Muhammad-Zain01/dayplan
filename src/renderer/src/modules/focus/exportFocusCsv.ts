import type { FocusCalendarBlock } from '../../../../shared/domain'
import { secondsOf } from '../../../../shared/activityReport'

export function exportFocusCsv(blocks: readonly FocusCalendarBlock[]): void {
  const rows = [
    ['Activity', 'Date', 'Start UTC', 'End UTC', 'Seconds', 'Session', 'Task ID'],
    ...blocks.map((b) => [b.activity ?? '', b.date, b.start, b.end, String(secondsOf(b)), b.sessionId, b.taskId ?? '']),
  ]
  const csv = rows
    .map((row) => row.map((value) => '"' + (/^[\s]*[=+@-]/.test(value) ? "'" : '') + value.replaceAll('"', '""') + '"').join(','))
    .join('\r\n')
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' }))
  link.download = 'dayplan-focus.csv'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}
