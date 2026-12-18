import type { McpServer } from '@modelcontextprotocol/server'
import * as z from 'zod/v4'
import type { GoalDraft } from '../../shared/domain'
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
const PrioritySchema = z.number().int().min(1).max(4).describe('Todoist priority value: 4 is P1 (urgent), 1 is P4 (normal).')

const GoalSchema = z.object({
  id: z.string(),
  workspaceId: z.string(),
  periodType: PeriodTypeSchema,
  periodStart: z.iso.date(),
  title: z.string(),
  targetValue: z.number(),
  unit: z.string(),
  priority: z.number().int(),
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
    pace: z.enum(['ahead', 'on_track', 'behind']),
  }),
})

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
        return toolResult({ goals: [...current.week, ...current.month, ...current.year] })
      }
      return toolResult({ goals: await this.goalService.list(workspace_id, { periodType: period_type, periodStart: this.periodStart(period_type, period_date) }) })
    })

    server.registerTool('goal_create', {
      description: 'Create a measurable weekly, monthly, or yearly goal in the specified workspace immediately. A numeric target and unit are required. The period defaults to the current one and the deadline defaults to its last day.',
      inputSchema: z.object({
        workspace_id: WorkspaceIdSchema,
        period_type: PeriodTypeSchema,
        period_date: DateKeySchema.optional().describe('Any date inside the period. Must be in the current period or a later one.'),
        title: TitleSchema,
        target_value: AmountSchema,
        unit: UnitSchema,
        priority: PrioritySchema.optional(),
        deadline: DateKeySchema.optional(),
        parent_goal_id: GoalIdSchema.optional().describe('A monthly or yearly goal this one supports.'),
      }).strict(),
      outputSchema: GoalSchema,
      annotations: WRITE_ANNOTATIONS,
    }, async (input) => {
      const periodStart = this.periodStart(input.period_type, input.period_date)
      return toolResult(this.goalService.create(input.workspace_id, {
        periodType: input.period_type,
        periodStart,
        title: input.title,
        targetValue: input.target_value,
        unit: input.unit,
        priority: input.priority ?? 1,
        deadline: input.deadline ?? periodLastDay(input.period_type, periodStart),
        parentGoalId: input.parent_goal_id ?? null,
      }))
    })

    server.registerTool('goal_update', {
      description: 'Change the title, target, unit, priority, deadline, or parent of a goal in the specified workspace immediately. Omitted fields stay as they are. Reviewed goals can’t be changed.',
      inputSchema: z.object({
        workspace_id: WorkspaceIdSchema,
        goal_id: GoalIdSchema,
        title: TitleSchema.optional(),
        target_value: AmountSchema.optional(),
        unit: UnitSchema.optional(),
        priority: PrioritySchema.optional(),
        deadline: DateKeySchema.optional(),
        parent_goal_id: GoalIdSchema.nullable().optional().describe('Use null to remove the parent.'),
      }).strict(),
      outputSchema: GoalSchema,
      annotations: { ...WRITE_ANNOTATIONS, idempotentHint: true },
    }, async ({ workspace_id, goal_id, ...changes }) => {
      const goal = this.goalService.get(workspace_id, goal_id)
      const draft: GoalDraft = {
        periodType: goal.periodType,
        periodStart: goal.periodStart,
        title: changes.title ?? goal.title,
        targetValue: changes.target_value ?? goal.targetValue,
        unit: changes.unit ?? goal.unit,
        priority: changes.priority ?? goal.priority,
        deadline: changes.deadline ?? goal.deadline,
        parentGoalId: changes.parent_goal_id === undefined ? goal.parentGoalId : changes.parent_goal_id,
      }
      return toolResult(this.goalService.update(workspace_id, goal_id, draft))
    })

    server.registerTool('goal_add_progress', {
      description: 'Log progress towards a goal in the specified workspace immediately. Each call adds another entry. The goal completes automatically when the total reaches its target. The date defaults to today and must be inside the goal’s period.',
      inputSchema: z.object({
        workspace_id: WorkspaceIdSchema,
        goal_id: GoalIdSchema,
        amount: AmountSchema,
        note: z.string().trim().max(280).optional(),
        recorded_on: DateKeySchema.optional(),
      }).strict(),
      outputSchema: GoalSchema,
      annotations: WRITE_ANNOTATIONS,
    }, async ({ workspace_id, goal_id, amount, note, recorded_on }) => {
      return toolResult(this.goalService.addProgress(workspace_id, goal_id, { amount, note: note ?? null, recordedOn: recorded_on ?? localDateKey(this.clock()) }))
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

  private periodStart(periodType: z.output<typeof PeriodTypeSchema>, date: string | undefined): string {
    return periodStartFor(periodType, date ? startOfLocalDay(date) : this.clock())
  }
}
