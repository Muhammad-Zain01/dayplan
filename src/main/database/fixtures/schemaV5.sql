CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL);
CREATE TABLE settings (key TEXT PRIMARY KEY, value BLOB NOT NULL, updated_at TEXT NOT NULL);
CREATE TABLE workspaces (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 80),
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          archived_at TEXT,
          onboarding_completed_at TEXT
        );
CREATE TABLE owner_profile (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          display_name TEXT,
          avatar_path TEXT,
          updated_at TEXT NOT NULL
        );
CREATE TABLE workspace_settings (
          workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
          key TEXT NOT NULL CHECK (key IN ('todoist_token', 'focus_timer_preferences')),
          value BLOB NOT NULL,
          updated_at TEXT NOT NULL,
          PRIMARY KEY (workspace_id, key)
        );
CREATE TABLE "focus_sessions" (
          id TEXT PRIMARY KEY,
          workspace_id TEXT NOT NULL REFERENCES workspaces(id),
          kind TEXT NOT NULL CHECK (kind IN ('focus', 'break')),
          status TEXT NOT NULL CHECK (status IN ('running', 'paused', 'completed', 'ended_early')),
          target_seconds INTEGER NOT NULL CHECK (target_seconds > 0),
          actual_seconds INTEGER NOT NULL DEFAULT 0 CHECK (actual_seconds >= 0),
          started_at TEXT NOT NULL,
          ended_at TEXT,
          last_heartbeat_at TEXT NOT NULL,
          created_at TEXT NOT NULL
        );
CREATE TABLE "focus_intervals" (
          id TEXT PRIMARY KEY,
          session_id TEXT NOT NULL REFERENCES "focus_sessions"(id) ON DELETE CASCADE,
          started_at TEXT NOT NULL,
          ended_at TEXT,
          actual_seconds INTEGER CHECK (actual_seconds IS NULL OR actual_seconds >= 0)
        );
CREATE UNIQUE INDEX focus_sessions_single_active
          ON focus_sessions((1)) WHERE status IN ('running', 'paused');
CREATE INDEX focus_sessions_workspace_kind_status_started
          ON focus_sessions(workspace_id, kind, status, started_at);
CREATE UNIQUE INDEX focus_intervals_single_open
          ON focus_intervals(session_id) WHERE ended_at IS NULL;
CREATE INDEX focus_intervals_started_ended
          ON focus_intervals(started_at, ended_at);
CREATE TABLE app_state (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          active_workspace_id TEXT NOT NULL REFERENCES workspaces(id),
          initial_setup_required INTEGER NOT NULL CHECK (initial_setup_required IN (0, 1))
        );
CREATE TABLE task_templates (
          id TEXT PRIMARY KEY,
          workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
          name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 80),
          tasks_json TEXT NOT NULL,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
CREATE INDEX task_templates_workspace_updated
          ON task_templates(workspace_id, updated_at DESC);