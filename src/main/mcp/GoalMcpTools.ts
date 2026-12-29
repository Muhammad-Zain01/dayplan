import type { McpServer } from '@modelcontextprotocol/server'
import * as z from 'zod/v4'
import type { GoalType } from '../../shared/goalKinds'
import type { GoalDraft, GoalWithProgress } from '../../shared/domain'
import { checklistShares } from '../../shared/checklist'
import { GOAL_MEASURES, GOAL_TYPES, MAX_CHECKLIST_ITEMS, MAX_STAGES } from '../../shared/goalKinds'
import { PeriodTypeSchema } from '../../shared/goalSchemas'
import { isDateKey, localDateKey, periodLastDay, periodStartFor, startOfLocalDay } from '../../shared/period'
import type { GoalService } from '../goals/GoalService'
import { READ_ONLY_ANNOTATIONS, toolResult } from './toolResult'

const WorkspaceIdSchema = z.string().uuid()
const GoalIdSchema = z.string().uuid()
const DateKeySchema = z.string().refine(isDateKey, 'Use a real date in YYYY-MM-DD form.')
const TitleSchema = z.string().trim().min(1).max(120)
const UnitSchema = z.string().trim().min(1).max(24).describe('What the target counts, such as hours, pages, or posts.')
const AmountSchema = z.number().gt(0).max(1_000_000)
const TypeSchema = z.enum(GOAL_TYPES).describe('primary must be completed, secondary is optional, and supporting helps a primary or secondary goal.')
const MeasureSchema = z.enum(GOAL_MEASURES).describe('number adds up progress towards a target, percentage sets the current value, stages moves through ordered levels, and checklist ticks items off in any order.')
const StagesInputSchema = z.array(z.object({
  name: z.string().trim().min(1).max(24),
  date: DateKeySchema.nullable().optional().describe('Optional day by which to reach this stage.'),
}).strict()).min(2).max(MAX_STAGES).describe('For a stages goal: levels in order. The first is where the person is now, the last is the goal.')
const ChecklistInputSchema = z.array(z.object({
  name: z.string().trim().min(1).max(60),
  weight: z.number().gt(0).max(100).nullable().optional().describe('Share of the goal in percent. Items without a weight split what is left equally.'),
}).strict()).min(1).max(MAX_CHECKLIST_ITEMS).describe('For a checklist goal: the items to tick off. Weights can’t add up to more than 100.')
const ParentSchema = GoalIdSchema.describe('The primary or secondary goal this one follows, from a longer period: a week goal can follow a month or year goal, a month goal a year goal. Required for a supporting goal, which may also help a goal in the same period.')

const GoalSchema = z.object({
  id: z.string(),
  workspaceId: z.string(),
  periodType: PeriodTypeSchema,
  periodStart: z.iso.date(),
  title: z.string(),
  type: z.enum(GOAL_TYPES),
  measure: z.enum(GOAL_MEASURES),
  stages: z.array(z.object({ name: z.string(), date: z.string().nullable() })).nullable(),
  checklist: z.array(z.object({ id: z.string(), name: z.string(), weight: z.number().nullable(), share: z.number(), done: z.boolean() })).nullable(),
  targetValue: z.number(),
  unit: z.string(),
  deadline: z.iso.date(),
  status: z.enum(['active', 'completed', 'missed', 'dropped', 'carried']),
  completedAt: z.string().nullable(),
  parentGoalId: z.string().nullable(),
  parentTitle: z.string().nullable(),
  carriedFromGoalId: z.string().nullable(),
  reviewedAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
  progress: z.object({
    value: z.number(),
    percent: z.number(),
    remaining: z.number(),
    isOverdue: z.boolean(),
    pace: z.enum(['ahead', 'on_track', 'behind']).nullable(),
  }),
})

/** Supporting goals are listed in their own periods, linked by parentGoalId. Checklist items say what they count for. */
function toOutput({ linked: _linked, checklist, progress: { doneItemIds, ...progress }, ...goal }: GoalWithProgress): z.output<typeof GoalSchema> {
  const shares = checklist && checklistShares(checklist)
  return { ...goal, progress, checklist: checklist && checklist.map((item, index) => ({ ...item, share: shares![index]!, done: doneItemIds.includes(item.id) })) }
}

const withDates = (stages: z.output<typeof StagesInputSchema>) => stages.map((stage) => ({ name: stage.name, date: stage.date ?? null }))

const WRITE_ANNOTATIONS = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false } as const

export class GoalMcpTools {
  constructor(
    private readonly goalService: GoalService,
    private readonly clock: () => Date = () => new Date(),
  ) {}

  register(server: McpServer): void {
    server.registerTool('goals_list', {
      description: 'List goals with their progress for the specified workspace. Without a period it returns this week, this month, and this year. With period_type it returns that period; add any date inside the period as period_date to look at another one.',
      inputSchema: z.object({ workspace_id: WorkspaceIdSchema, period_type: PeriodTypeSchema.optional(), period_date: DateKeySchema.optional() }).strict(),
      outputSchema: z.object({ goals: z.array(GoalSchema) }),
      annotations: READ_ONLY_ANNOTATIONS,
    }, async ({ workspace_id, period_type, period_date }) => {
      if (!period_type) {
        if (period_date) throw new Error('Add period_type when you use period_date.')
        const current = await this.goalService.listCurrent(workspace_id)
        return toolResult({ goals: [...current.week, ...current.month, ...current.year].map(toOutput) })
      }
      const goals = await this.goalService.list(workspace_id, { periodType: period_type, periodStart: this.periodStart(period_type, period_date) })
      return toolResult({ goals: goals.map(toOutput) })
    })

    server.registerTool('goal_create', {
      description: 'Create a weekly, monthly, or yearly goal in the specified workspace immediately. A number goal needs target_value and unit, a stages goal needs stages, a checklist goal needs checklist, and a supporting goal needs parent_goal_id. The type defaults to secondary and the measure to number. The period defaults to the current one and the deadline defaults to its last day.',
      inputSchema: z.object({
        workspace_id: WorkspaceIdSchema,
        period_type: PeriodTypeSchema,
        period_date: DateKeySchema.optional().describe('Any date inside the period. Must be in the current period or a later one.'),
        title: TitleSchema,
        type: TypeSchema.optional(),
        measure: MeasureSchema.optional(),
        target_value: AmountSchema.optional(),
        unit: UnitSchema.optional(),
        stages: StagesInputSchema.optional(),
        checklist: ChecklistInputSchema.optional(),
        deadline: DateKeySchema.optional(),
        parent_goal_id: ParentSchema.optional(),
      }).strict(),
      outputSchema: GoalSchema,
      annotations: WRITE_ANNOTATIONS,
    }, async (input) => {
      const periodStart = this.periodStart(input.period_type, input.period_date)
      return toolResult(toOutput(this.goalService.create(input.workspace_id, {
        periodType: input.period_type,
        periodStart,
        title: input.title,
        type: input.type ?? 'secondary',
        measure: input.measure ?? (input.stages ? 'stages' : input.checklist ? 'checklist' : 'number'),
        stages: input.stages ? withDates(input.stages) : null,
        checklist: input.checklist ?? null,
        targetValue: input.target_value,
        unit: input.unit,
        deadline: input.deadline ?? periodLastDay(input.period_type, periodStart),
        parentGoalId: input.parent_goal_id ?? null,
      })))
    })

    server.registerTool('goal_update', {
      description: 'Change the title, type, target, unit, stages, checklist, deadline, or followed goal of a goal in the specified workspace immediately. Omitted fields stay as they are. A new checklist replaces the old one; items that keep their name stay ticked. The measure can’t change once there is progress. Reviewed goals can’t be changed.',
      inputSchema: z.object({
        workspace_id: WorkspaceIdSchema,
        goal_id: GoalIdSchema,
        title: TitleSchema.optional(),
        type: TypeSchema.optional(),
        measure: MeasureSchema.optional(),
        target_value: AmountSchema.optional(),
        unit: UnitSchema.optional(),
        stages: StagesInputSchema.optional(),
        checklist: ChecklistInputSchema.optional(),
        deadline: DateKeySchema.optional(),
        parent_goal_id: ParentSchema.nullable().optional(),
      }).strict(),
      outputSchema: GoalSchema,
      annotations: { ...WRITE_ANNOTATIONS, idempotentHint: true },
    }, async ({ workspace_id, goal_id, ...changes }) => {
      const goal = this.goalService.get(workspace_id, goal_id)
      const type = changes.type ?? (changes.parent_goal_id === null && goal.type === 'supporting' ? 'secondary' : goal.type)
      const draft: GoalDraft = {
        periodType: goal.periodType,
        periodStart: goal.periodStart,
        title: changes.title ?? goal.title,
        type,
        measure: changes.measure ?? goal.measure,
        stages: changes.stages ? withDates(changes.stages) : goal.stages,
        checklist: changes.checklist ?? goal.checklist,
        targetValue: changes.target_value ?? goal.targetValue,
        unit: changes.unit ?? goal.unit,
        deadline: changes.deadline ?? goal.deadline,
        parentGoalId: changes.parent_goal_id === undefined ? this.keptParentId(workspace_id, goal, type) : changes.parent_goal_id,
      }
      return toolResult(toOutput(this.goalService.update(workspace_id, goal_id, draft)))
    })

    server.registerTool('goal_add_progress', {
      description: 'Log progress towards a goal in the specified workspace immediately. For a number goal, amount is added to the total. For a percentage goal, amount is the new current percentage. For a stages goal, pass stage with the name of the level now reached. A checklist goal uses goal_check_item instead. The goal completes automatically when it reaches its target. The date defaults to today; once the period has started it must be inside it.',
      inputSchema: z.object({
        workspace_id: WorkspaceIdSchema,
        goal_id: GoalIdSchema,
        amount: AmountSchema.optional(),
        stage: z.string().trim().min(1).max(24).optional(),
        note: z.string().trim().max(280).optional(),
        recorded_on: DateKeySchema.optional(),
      }).strict(),
      outputSchema: GoalSchema,
      annotations: WRITE_ANNOTATIONS,
    }, async ({ workspace_id, goal_id, amount, stage, note, recorded_on }) => {
      const value = this.progressAmount(this.goalService.get(workspace_id, goal_id), amount, stage)
      return toolResult(toOutput(this.goalService.addProgress(workspace_id, goal_id, { amount: value, note: note ?? null, recordedOn: recorded_on ?? localDateKey(this.clock()) })))
    })

    server.registerTool('goal_check_item', {
      description: 'Tick or untick one item of a checklist goal in the specified workspace immediately. Name the item as it is written on the goal. done defaults to true. The goal completes automatically when every item is ticked.',
      inputSchema: z.object({ workspace_id: WorkspaceIdSchema, goal_id: GoalIdSchema, item: z.string().trim().min(1).max(60), done: z.boolean().optional() }).strict(),
      outputSchema: GoalSchema,
      annotations: { ...WRITE_ANNOTATIONS, idempotentHint: true },
    }, async ({ workspace_id, goal_id, item, done }) => {
      const { checklist } = this.goalService.get(workspace_id, goal_id)
      if (!checklist) throw new Error('This goal has no checklist.')
      const found = checklist.find((candidate) => candidate.name.toLowerCase() === item.toLowerCase())
      if (!found) throw new Error(`Choose one of the items: ${checklist.map((candidate) => candidate.name).join(', ')}.`)
      return toolResult(toOutput(this.goalService.setChecklistItem(workspace_id, goal_id, found.id, done ?? true)))
    })

    server.registerTool('goal_delete', {
      description: 'Delete a goal in the specified workspace immediately. Its progress entries are removed too. The goal can only be brought back from a Supabase backup or a copy of the database. Reviewed goals can’t be deleted.',
      inputSchema: z.object({ workspace_id: WorkspaceIdSchema, goal_id: GoalIdSchema }).strict(),
      outputSchema: z.object({ deleted: z.literal(true) }),
      annotations: { ...WRITE_ANNOTATIONS, destructiveHint: true },
    }, async ({ workspace_id, goal_id }) => {
      this.goalService.delete(workspace_id, goal_id)
      return toolResult({ deleted: true })
    })
  }

  private progressAmount(goal: GoalWithProgress, amount: number | undefined, stage: string | undefined): number {
    if (goal.measure !== 'stages') {
      if (amount === undefined || stage !== undefined) throw new Error('Give an amount for this goal.')
      return amount
    }
    if (stage === undefined || amount !== undefined) throw new Error('Give the stage that was reached.')
    const index = goal.stages?.findIndex((candidate) => candidate.name.toLowerCase() === stage.toLowerCase()) ?? -1
    if (index < 1) throw new Error(`Choose one of the stages after the first: ${goal.stages?.slice(1).map((candidate) => candidate.name).join(', ')}.`)
    return index
  }

  /** A link within one period only exists for a supporting goal, so it goes when the goal stops being one. */
  private keptParentId(workspaceId: string, goal: GoalWithProgress, type: GoalType): string | null {
    if (!goal.parentGoalId || type === 'supporting') return goal.parentGoalId
    return this.goalService.get(workspaceId, goal.parentGoalId).periodType === goal.periodType ? null : goal.parentGoalId
  }

  private periodStart(periodType: z.output<typeof PeriodTypeSchema>, date: string | undefined): string {
    return periodStartFor(periodType, date ? startOfLocalDay(date) : this.clock())
  }
}
