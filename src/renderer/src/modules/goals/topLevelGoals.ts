import type { GoalWithProgress } from '../../../../shared/domain'

/** Supporting goals whose main goal is in the same list are shown inside it instead of on their own. */
export function topLevelGoals(goals: readonly GoalWithProgress[]): GoalWithProgress[] {
  const mains = new Set(goals.filter((goal) => goal.type !== 'supporting').map((goal) => goal.id))
  return goals.filter((goal) => goal.type !== 'supporting' || !goal.parentGoalId || !mains.has(goal.parentGoalId))
}
