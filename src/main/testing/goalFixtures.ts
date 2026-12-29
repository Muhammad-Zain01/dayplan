import { vi } from 'vitest'
import type { GoalDraft } from '../../shared/domain'
import { periodLastDay } from '../../shared/period'
import { FocusSessionRepository } from '../focus/FocusSessionRepository'
import { GoalProgressRepository } from '../goals/GoalProgressRepository'
import { GoalRepository } from '../goals/GoalRepository'
import { GoalService } from '../goals/GoalService'
import { LocalGoalReader } from '../goals/LocalGoalReader'
import { PeriodReviewRepository } from '../reviews/PeriodReviewRepository'
import { ReviewService } from '../reviews/ReviewService'
import { ReadSourceSelector } from '../sources/ReadSourceSelector'
import { TaskTemplateRepository } from '../templates/TaskTemplateRepository'
import { WorkspaceApplicationService } from '../workspaces/WorkspaceApplicationService'
import { WorkspaceRepository } from '../workspaces/WorkspaceRepository'
import { TestDatabase } from './testDatabase'

export class GoalFixture {
  now = new Date(2026, 11, 18, 12, 0)
  readonly testDatabase = new TestDatabase()
  readonly database = this.testDatabase.database
  readonly goals = new GoalRepository(this.database)
  readonly progress = new GoalProgressRepository(this.database)
  readonly workspaces = new WorkspaceApplicationService(new WorkspaceRepository(this.database), { isTodoistConfigured: () => false } as never)
  readonly reviews = new PeriodReviewRepository(this.database)
  readonly sources = new ReadSourceSelector({ focus: new FocusSessionRepository(this.database), goals: new LocalGoalReader(this.goals, this.progress), reviews: this.reviews, templates: new TaskTemplateRepository(this.database) })
  readonly onChange = vi.fn()
  readonly service = new GoalService(this.database, this.goals, this.progress, this.sources, this.workspaces, this.onChange, () => this.now)
  readonly reviewService = new ReviewService(this.database, this.reviews, this.goals, this.progress, this.sources, this.workspaces, this.onChange, () => this.now)

  cleanUp(): void {
    this.testDatabase.cleanUp()
  }
}

export function goalDraft(changes: Partial<GoalDraft> = {}): GoalDraft {
  const periodType = changes.periodType ?? 'week'
  const periodStart = changes.periodStart ?? { week: '2026-12-14', month: '2026-12-01', year: '2026-01-01' }[periodType]
  return { periodType, periodStart, title: 'Write posts', type: changes.parentGoalId ? 'supporting' : 'secondary', measure: 'number', targetValue: 4, unit: 'posts', deadline: periodLastDay(periodType, periodStart), ...changes }
}
