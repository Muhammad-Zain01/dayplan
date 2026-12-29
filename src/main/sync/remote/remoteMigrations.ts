export interface RemoteMigration {
  version: number
  statements: readonly string[]
}

const sourceColumns = `
  source_device_id uuid,
  synced_at timestamptz NOT NULL DEFAULT now()`

const reference = (table: string): string => `REFERENCES dayplan.${table}(id) DEFERRABLE INITIALLY DEFERRED`

export const REMOTE_MIGRATIONS: readonly RemoteMigration[] = [{
  version: 1,
  statements: [
    `CREATE TABLE dayplan.meta (key text PRIMARY KEY, value text NOT NULL)`,
    `CREATE TABLE dayplan.devices (
      id uuid PRIMARY KEY,
      platform text NOT NULL,
      app_version text NOT NULL,
      first_seen_at timestamptz NOT NULL DEFAULT now(),
      last_sync_at timestamptz
    )`,
    `CREATE TABLE dayplan.workspaces (
      id uuid PRIMARY KEY,
      name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 80),
      onboarding_completed_at timestamptz,
      archived_at timestamptz,
      created_at timestamptz NOT NULL,
      updated_at timestamptz NOT NULL,
      deleted_at timestamptz,${sourceColumns}
    )`,
    `CREATE TABLE dayplan.task_templates (
      id uuid PRIMARY KEY,
      workspace_id uuid NOT NULL ${reference('workspaces')},
      name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 80),
      tasks jsonb NOT NULL,
      created_at timestamptz NOT NULL,
      updated_at timestamptz NOT NULL,
      deleted_at timestamptz,${sourceColumns}
    )`,
    `CREATE INDEX task_templates_workspace ON dayplan.task_templates(workspace_id)`,
    `CREATE TABLE dayplan.focus_sessions (
      id uuid PRIMARY KEY,
      workspace_id uuid NOT NULL ${reference('workspaces')},
      kind text NOT NULL CHECK (kind IN ('focus', 'break')),
      status text NOT NULL CHECK (status IN ('running', 'paused', 'completed', 'ended_early')),
      target_seconds integer NOT NULL CHECK (target_seconds > 0),
      actual_seconds integer NOT NULL CHECK (actual_seconds >= 0),
      started_at timestamptz NOT NULL,
      ended_at timestamptz,
      last_heartbeat_at timestamptz NOT NULL,
      created_at timestamptz NOT NULL,
      updated_at timestamptz NOT NULL,
      deleted_at timestamptz,${sourceColumns}
    )`,
    `CREATE INDEX focus_sessions_workspace_ended ON dayplan.focus_sessions(workspace_id, ended_at)`,
    `CREATE TABLE dayplan.focus_intervals (
      id uuid PRIMARY KEY,
      session_id uuid NOT NULL ${reference('focus_sessions')},
      started_at timestamptz NOT NULL,
      ended_at timestamptz,
      actual_seconds integer CHECK (actual_seconds IS NULL OR actual_seconds >= 0),
      updated_at timestamptz NOT NULL,
      deleted_at timestamptz,${sourceColumns}
    )`,
    `CREATE INDEX focus_intervals_session ON dayplan.focus_intervals(session_id)`,
    `CREATE INDEX focus_intervals_started_ended ON dayplan.focus_intervals(started_at, ended_at)`,
    `CREATE TABLE dayplan.goals (
      id uuid PRIMARY KEY,
      workspace_id uuid NOT NULL ${reference('workspaces')},
      period_type text NOT NULL CHECK (period_type IN ('week', 'month', 'year')),
      period_start date NOT NULL,
      title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 120),
      target_value numeric(12,2) NOT NULL CHECK (target_value > 0 AND target_value <= 1000000),
      unit text NOT NULL CHECK (length(btrim(unit)) BETWEEN 1 AND 24),
      priority integer NOT NULL CHECK (priority BETWEEN 1 AND 4),
      deadline date NOT NULL,
      status text NOT NULL CHECK (status IN ('active', 'completed', 'missed', 'dropped', 'carried')),
      completed_at timestamptz,
      parent_goal_id uuid ${reference('goals')},
      carried_from_goal_id uuid ${reference('goals')},
      reviewed_at timestamptz,
      created_at timestamptz NOT NULL,
      updated_at timestamptz NOT NULL,
      deleted_at timestamptz,${sourceColumns}
    )`,
    `CREATE INDEX goals_workspace_period ON dayplan.goals(workspace_id, period_type, period_start)`,
    `CREATE TABLE dayplan.goal_progress_entries (
      id uuid PRIMARY KEY,
      goal_id uuid NOT NULL ${reference('goals')},
      amount numeric(12,2) NOT NULL CHECK (amount > 0 AND amount <= 1000000),
      note text CHECK (note IS NULL OR length(note) <= 280),
      recorded_on date NOT NULL,
      created_at timestamptz NOT NULL,
      updated_at timestamptz NOT NULL,
      deleted_at timestamptz,${sourceColumns}
    )`,
    `CREATE INDEX goal_progress_entries_goal ON dayplan.goal_progress_entries(goal_id)`,
    // One review per period is enforced on the computer. A unique index here could block every later upload.
    `CREATE TABLE dayplan.period_reviews (
      id uuid PRIMARY KEY,
      workspace_id uuid NOT NULL ${reference('workspaces')},
      period_type text NOT NULL CHECK (period_type IN ('week', 'month', 'year')),
      period_start date NOT NULL,
      period_end date NOT NULL,
      goals_total integer NOT NULL CHECK (goals_total >= 0),
      goals_completed integer NOT NULL CHECK (goals_completed >= 0 AND goals_completed <= goals_total),
      completed_at timestamptz NOT NULL,
      created_at timestamptz NOT NULL,
      updated_at timestamptz NOT NULL,
      deleted_at timestamptz,${sourceColumns}
    )`,
    `CREATE INDEX period_reviews_workspace_period ON dayplan.period_reviews(workspace_id, period_type, period_start)`,
    `CREATE TABLE dayplan.period_review_items (
      id uuid PRIMARY KEY,
      review_id uuid NOT NULL ${reference('period_reviews')},
      goal_id uuid NOT NULL ${reference('goals')},
      final_value numeric(14,2) NOT NULL,
      target_value numeric(12,2) NOT NULL,
      outcome text NOT NULL CHECK (outcome IN ('done', 'not_done')),
      next_action text CHECK (next_action IN ('carry', 'drop')),
      carried_goal_id uuid ${reference('goals')},
      created_at timestamptz NOT NULL,
      updated_at timestamptz NOT NULL,
      deleted_at timestamptz,${sourceColumns},
      CHECK ((outcome = 'done' AND next_action IS NULL) OR (outcome = 'not_done' AND next_action IS NOT NULL))
    )`,
    `CREATE INDEX period_review_items_review ON dayplan.period_review_items(review_id)`,
  ],
}, {
  version: 2,
  statements: ['ALTER TABLE dayplan.focus_sessions ADD COLUMN activity text, ADD COLUMN task_id text'],
}, {
  // Goals can be edited in the Supabase dashboard, where nobody fills in change times by hand.
  version: 3,
  statements: [
    `CREATE FUNCTION dayplan.set_updated_at() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
      BEGIN
        IF NEW.updated_at = OLD.updated_at THEN
          NEW.updated_at := greatest(date_trunc('milliseconds', now()), OLD.updated_at + interval '1 millisecond');
        END IF;
        RETURN NEW;
      END $$`,
    ...['goals', 'goal_progress_entries'].flatMap((table) => [
      `CREATE TRIGGER set_updated_at BEFORE UPDATE ON dayplan.${table} FOR EACH ROW EXECUTE FUNCTION dayplan.set_updated_at()`,
      `ALTER TABLE dayplan.${table} ALTER COLUMN id SET DEFAULT gen_random_uuid(),
        ALTER COLUMN created_at SET DEFAULT date_trunc('milliseconds', now()), ALTER COLUMN updated_at SET DEFAULT date_trunc('milliseconds', now())`,
    ]),
    `ALTER TABLE dayplan.goals ALTER COLUMN status SET DEFAULT 'active', ALTER COLUMN priority SET DEFAULT 1`,
  ],
}, {
  // Goal types replace priority, converted the same way as on each computer. Change times must not move.
  version: 4,
  statements: [
    `ALTER TABLE dayplan.goals
      ADD COLUMN goal_type text NOT NULL DEFAULT 'secondary' CHECK (goal_type IN ('primary', 'secondary', 'supporting')),
      ADD COLUMN measure text NOT NULL DEFAULT 'number' CHECK (measure IN ('number', 'percentage', 'stages')),
      ADD COLUMN stages text`,
    `ALTER TABLE dayplan.goals DISABLE TRIGGER set_updated_at`,
    `UPDATE dayplan.goals AS goal SET goal_type = CASE
      WHEN goal.parent_goal_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM dayplan.goals child WHERE child.parent_goal_id = goal.id AND child.deleted_at IS NULL) THEN 'supporting'
      WHEN goal.priority = 4 THEN 'primary'
      ELSE 'secondary' END`,
    `UPDATE dayplan.goals SET parent_goal_id = NULL WHERE goal_type <> 'supporting' AND parent_goal_id IS NOT NULL`,
    `ALTER TABLE dayplan.goals ENABLE TRIGGER set_updated_at`,
    `ALTER TABLE dayplan.goals DROP COLUMN priority`,
  ],
}, {
  version: 5,
  statements: [
    `ALTER TABLE dayplan.goals
      DROP CONSTRAINT goals_measure_check,
      ADD CONSTRAINT goals_measure_check CHECK (measure IN ('number', 'percentage', 'stages', 'checklist')),
      ADD COLUMN checklist text`,
    `ALTER TABLE dayplan.goal_progress_entries ADD COLUMN item_id uuid`,
  ],
}]
