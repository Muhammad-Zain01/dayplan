import { useState } from 'react'
import { ClipboardCheck } from 'lucide-react'
import type { DueReview } from '../../../../shared/domain'
import { addLocalDays, dateRangeLabel, periodLabel } from '../../../../shared/period'
import { Button } from '@/components/ui/button'
import { useReadSource } from '@/modules/sources/ReadSourceContext'
import { useReviews } from './ReviewProvider'

const ADJECTIVES = { week: 'weekly', month: 'monthly', year: 'yearly' } as const

function alertText(reviews: readonly DueReview[]): string {
  const [first] = reviews
  if (!first) return ''
  if (reviews.length > 1) return `${reviews.length} reviews are ready`
  const period = first.periodType === 'week'
    ? dateRangeLabel(first.periodStart, addLocalDays(first.periodEnd, -1)).replace(/, \d{4}$/, '')
    : periodLabel(first.periodType, first.periodStart)
  return `Your ${ADJECTIVES[first.periodType]} review for ${period} is ready`
}

/** Hidden state lives in memory only, so the reminder returns on the next launch. */
export function ReviewAlertBar() {
  const { dueReviews, startReviews } = useReviews()
  const { source } = useReadSource()
  const [hidden, setHidden] = useState(false)
  if (hidden || dueReviews.length === 0 || source === 'supabase') return null

  return <div role="status" data-review-alert className="animate-rise mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/25 bg-primary-soft px-4 py-2.5 text-[13px]">
    <span className="flex items-center gap-2 font-medium"><ClipboardCheck size={16} className="text-primary" aria-hidden="true" />{alertText(dueReviews)}</span>
    <span className="flex items-center gap-1.5">
      <Button size="sm" variant="ghost" onClick={() => setHidden(true)}>Remind me later</Button>
      <Button size="sm" onClick={() => startReviews(dueReviews)}>Review now</Button>
    </span>
  </div>
}
