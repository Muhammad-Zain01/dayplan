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
}]
