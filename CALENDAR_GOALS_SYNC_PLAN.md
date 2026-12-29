# Calendar, Goals, Reviews, and Supabase Backup: Implementation Plan

Status (December 18, 2026): Phases 0 to 5 are implemented and tested on macOS, and nothing is committed. A checked box means it was verified by a test or in the running test app.

Still open: the documentation and CI changes of Phase 6, a real Supabase project, and everything on Windows.

This plan adds four capabilities to Dayplan without changing its local-first design:

1. **Calendar**: month, week, and day views of recorded focus time, with hours worked per day.
2. **Goals**: measurable yearly, monthly, and weekly goals with priority, deadline, and logged progress. (Priority was later replaced by goal types, and Percentage and Stages measures were added; see ARCHITECTURE.md.)
3. **Reviews**: end-of-week, end-of-month, and end-of-year checklists, announced by an alert bar.
4. **Supabase backup**: one-way, duplicate-free upload of local data, a difference check, and a read-only Supabase view.

SQLite under `userData` remains the source of truth. Todoist remains the source of truth for tasks. Supabase is a backup and read-only mirror in this plan. Two-way sync is designed for but deferred (see [Later](#later-not-in-this-plan)).

---

## Contents

- [Decisions and defaults](#decisions-and-defaults)
- [Architecture overview](#architecture-overview)
- [Phase 0: Groundwork](#phase-0-groundwork)
- [Phase 1: Calendar](#phase-1-calendar)
- [Phase 2: Goals](#phase-2-goals)
- [Phase 3: Reviews and alert bar](#phase-3-reviews-and-alert-bar)
- [Phase 4: Supabase backup sync](#phase-4-supabase-backup-sync)
- [Phase 5: Difference check and Supabase view](#phase-5-difference-check-and-supabase-view)
- [Phase 6: Hardening, documentation, and release](#phase-6-hardening-documentation-and-release)
- [Cross-cutting requirements](#cross-cutting-requirements)
- [Risks and mitigations](#risks-and-mitigations)
- [Later (not in this plan)](#later-not-in-this-plan)

---

## Decisions and defaults

| Topic | Decision |
|---|---|
| Source of truth | Local SQLite. Supabase is a backup and read-only mirror. |
| Week start | Monday (ISO week). Periods use the device's local time zone. |
| Period identity | A period is stored as its type plus its local start date (`YYYY-MM-DD`), so it stays stable if the device changes time zone. |
| Goal measurement | Every goal has a numeric target greater than 0 and a unit. Progress is the sum of logged entries. |
| Goal completion | A goal completes automatically when progress reaches its target. A review can also mark it done by hand. |
| Carry-over | A carried goal becomes a new goal in the next period with the remaining amount as its target. |
| Reviews | Weekly, monthly, and yearly. Due when a period has ended, has at least one goal, and has no saved review. |
| "Remind me later" | Hides the alert bar until the next app launch. |
| Sync direction | Upload only. Records are matched by ID, so there are no duplicates. A remote row is replaced only by a newer local version. |
| Deletes | Soft deletes (`deleted_at`) for every synced table, so deletes reach Supabase and can be restored. |
| Sync scope | All workspaces (including archived ones) under one connection. |
| Never uploaded | Todoist tokens, the Supabase connection string, `workspace_settings`, `settings`, `owner_profile`, `app_state`. |
| Active timers | Running or paused focus sessions and their intervals upload only after they finish. |
| Supabase credential | A Postgres connection string, stored in the global `settings` table as plain text at rest, like the Todoist token. Main process only. |
| Remote driver | `pg` (node-postgres, pure JavaScript, so no native rebuild). |
| Calendar rendering | Built in-house from the existing design system. No calendar library. |
| MCP | Calendar and goals get MCP tools through the same services. Sync and credentials are never exposed through MCP. |

---

### Choices made while building

- A goal's parent must overlap its period, so a week that spans two months can support a goal in either.
- A goal's period can't change once it has progress or child goals. Deleting a goal unlinks its children.
- A dropped goal becomes *missed* if it had progress and *dropped* if it had none. A carried goal skips periods that were already reviewed and keeps its parent only if the parent still fits.
- Pace compares progress with the whole days that have passed, with a 10% margin.
- **Save and connect** stores the string, tests it, and starts the first sync, so the string is sent only once. There is no separate test before saving. Cancelling at the different-project question disconnects.
- Uploads start 30 seconds after the first change, and later changes don't postpone them.
- A record that is newer in Supabase leaves the upload queue and shows up in the difference check.
- The owner's name is not uploaded. `sslmode=no-verify` is rejected too.

---

## Architecture overview

```text
React renderer (pages: Calendar, Goals, Settings > Backup and sync; ReviewAlertBar; DataSourceSwitch)
  └── typed preload bridge (narrow methods only)
        └── IpcController (sender + zod payload validation)
              ├── FocusCalendarService ─────────┐
              ├── GoalService ──────────────────┤── read through ReadSource (local | supabase)
              ├── ReviewService / ReviewScheduler│
              ├── TaskTemplateService ──────────┘
              ├── SyncService ── SyncOutboxRepository (SQLite)
              │      └── RemoteStore (pg Pool) ── RemoteSchemaMigrator
              ├── SyncDifferenceService
              └── SupabaseConnectionService (credential, main process only)
MCP (stdio / HTTP) ── GoalMcpTools, FocusCalendarMcpTools ── same services
```

New main-process modules:

```text
src/main/calendar/   FocusCalendarService
src/main/goals/      GoalRepository, GoalProgressRepository, GoalService
src/main/reviews/    PeriodReviewRepository, ReviewService, ReviewScheduler
src/main/sync/       SupabaseConnectionService, SyncOutboxRepository, SyncStateRepository,
                     SyncService, SyncScheduler, SyncDifferenceService,
                     remote/RemoteStore, remote/RemoteSchemaMigrator, remote/remoteMigrations,
                     remote/RemoteReadRepositories, remote/PgSqlClient
src/main/mcp/        GoalMcpTools, FocusCalendarMcpTools
src/shared/          period.ts, focusAggregation.ts, goalSchemas.ts, reviewSchemas.ts,
                     calendarSchemas.ts, syncSchemas.ts
```

Every new class has one responsibility. Services take repositories and readers as constructor arguments and are composed in `AppServices`. React components only render and call preload methods.

### Processes

- The **GUI process** runs `SyncService`, `SyncScheduler`, and `ReviewScheduler`.
- The **MCP stdio process** shares the SQLite file. It never syncs. Its writes (goal progress, timer actions) are still captured for upload by the database triggers described in Phase 4, so the GUI uploads them later.

---

## Phase 0: Groundwork

**Goal:** prepare shared rules and the database so later phases don't duplicate logic or need risky migrations.

### 0.1 Migration framework

- [x] Refactor `DatabaseMigrator` into an ordered list of migration objects (`{ version, apply(database) }`). Each runs in its own `immediate` transaction and records its version. Versions 1–5 must behave exactly as before.
- [x] Add a test that applies all migrations to an empty database, and to the existing v2, v3, v4, and v5 fixture schemas, and gets the same final schema each time.
- [x] Add a guard: if the database version is newer than the app knows, refuse to start with a clear message instead of corrupting data.

### 0.2 Migration v6: sync-ready columns and soft delete

- [x] `focus_sessions`: add `updated_at TEXT` and `deleted_at TEXT`. Backfill `updated_at = COALESCE(ended_at, last_heartbeat_at, created_at)`, then enforce it as required in repository writes.
- [x] `focus_intervals`: add `updated_at TEXT`, backfilled with `COALESCE(ended_at, started_at)`.
- [x] `task_templates`: add `deleted_at TEXT`.
- [x] `workspaces`: add `deleted_at TEXT` (reserved; workspaces are still archived, not deleted).
- [x] Add indexes `(workspace_id, updated_at)` where useful.
- [x] `FocusSessionRepository`: every state change (`createSession`, pause, resume, complete, end early, recovery, set remaining) sets `updated_at`. Heartbeats do **not** change `updated_at`.
- [x] `TaskTemplateRepository.delete` becomes a soft delete (`deleted_at` and `updated_at` set). `list` and `get` exclude deleted rows. `save` refuses to update a deleted row.

### 0.3 Shared period rules (`src/shared/period.ts`)

Pure functions with no Electron or DOM dependency, used by main, renderer, and tests:

- [x] `PeriodType = 'week' | 'month' | 'year'`.
- [x] `periodStartFor(type, date)`, `periodEndExclusive(type, start)`, `nextPeriodStart(type, start)`, `isPeriodAligned(type, startDate)`, `periodLabel(type, start)` (for example "Dec 14 – 20, 2026", "December 2026", "2026").
- [x] Local date helpers: `localDateKey(date)` and `startOfLocalDay(dateKey)`. These move out of `FocusSessionRepository`.
- [x] DST-safe day iteration: always build dates from year, month, and day components, never by adding 24 hours.

### 0.4 Shared focus aggregation (`src/shared/focusAggregation.ts`)

- [x] Move `addIntervalToLocalDays` and `addIntervalToLocalHours` out of `FocusSessionRepository` into pure functions that take plain interval records.
- [x] Add `splitIntervalByLocalDay(interval, rangeStart, rangeEnd, now)`, which returns per-day segments for the calendar.
- [x] `FocusSessionRepository.getDashboardMetrics` uses these functions, with existing tests unchanged and passing. The Supabase view in Phase 5 reuses the same functions, so totals can't drift between local and remote.

### Acceptance criteria

- [x] All existing tests pass. Migration tests cover v0 → v6 and v5 → v6 with real data preserved.
- [x] Deleting a template hides it everywhere but keeps the row with `deleted_at` set.
- [x] Focus totals are identical before and after the aggregation refactor.

---

## Phase 1: Calendar

**Goal:** see recorded focus time on a month, week, or day calendar, including past days and today, with hours worked per day.

### 1.1 Main process

`FocusCalendarService` (in `src/main/calendar/`), backed by a new read method on `FocusSessionRepository`:

- [x] `listIntervals(workspaceId, rangeStart, rangeEnd)` returns intervals that overlap the range, joined with their session's `kind` and `status`, excluding deleted sessions. It uses the existing `focus_intervals_started_ended` index.
- [x] `getCalendarRange(workspaceId, { from, to })` returns:

```ts
interface FocusCalendarRange {
  from: string                 // ISO, local midnight of the first day
  to: string                   // ISO, exclusive
  blocks: FocusCalendarBlock[] // split at local midnight
  days: Array<{ date: string; focusSeconds: number; breakSeconds: number; sessionCount: number }>
  totals: { focusSeconds: number; activeDays: number; bestDay: string | null }
  refreshedAt: string
}
interface FocusCalendarBlock {
  intervalId: string
  sessionId: string
  kind: 'focus' | 'break'
  sessionStatus: 'running' | 'paused' | 'completed' | 'ended_early'
  date: string                 // local YYYY-MM-DD the segment belongs to
  start: string                // ISO, clipped to the day
  end: string                  // ISO, clipped to the day; "now" for an open interval
  open: boolean                // true while the timer is running
}
```

- [x] Validation: `from` and `to` are ISO datetimes, `from < to`, and the span is at most 43 days (a six-week month grid plus slack).
- [x] Every day in the range is returned, including zero-value days. Future days return zero and no blocks.
- [x] Breaks appear as blocks but are excluded from `focusSeconds`, matching the existing focus totals rule.

### 1.2 IPC, preload, MCP

- [x] IPC channel `calendar:range` with a strict zod payload `{ from, to, source? }`. `source` is added in Phase 5.
- [x] Preload method `getFocusCalendar(from, to)`.
- [x] MCP tool `focus_calendar_list` (read-only, `workspace_id` required, range at most 43 days, annotations `readOnlyHint: true`).
- [x] `focus-timer:state` events trigger a calendar refresh in the renderer so a running block grows live.

### 1.3 Renderer

Components in `src/renderer/src/modules/calendar/`:

- [x] `CalendarPage`: page header with a Day / Week / Month segmented control (existing `segmented.tsx`), previous and next arrows, a **Today** button, and the visible range label.
- [x] `CalendarMonthView`: a 6 × 7 grid starting Monday. Each day shows total focus hours (for example "4 h 20 m") and a four-step intensity tint from `--chart-focus`. Today is outlined. Days outside the month are muted. Future days have no value. Clicking a day opens the day view.
- [x] `CalendarWeekView`: seven columns with a 24-hour grid. The header shows each day's total. Blocks are positioned by start and end minutes from local midnight.
- [x] `CalendarDayView`: one column with a 24-hour grid. On open it scrolls to 7 AM, or to the current time when that's later.
- [x] `CalendarBlock`: focus and break colors from existing tokens, with the time range shown when the block is tall enough. A running block has the existing `live-dot` treatment. Clicking it opens a popover with kind, status, start, end, and length.
- [x] `NowLine`: shown in today's column and updated every minute.
- [x] Range summary row (existing `MetricTile`): total focus time, active days, daily average, and best day.
- [x] States: loading skeleton, empty range ("No focus time recorded in this period"), and error with retry.
- [x] Keyboard: `T` for today, `D`, `W`, and `M` for views, and the left and right arrows to move back and forward. Blocks are buttons with labels such as "Focus, 9:00 to 9:25 AM, 25 minutes".
- [x] Sidebar entry **Calendar** (lucide `CalendarRange`) after Tasks. Add `'calendar'` to `AppSection`.
- [x] Move the page switch out of `App.tsx` into a small `AppPageRouter` component so `App.tsx` doesn't keep growing with each new page.
- [x] Layout uses minute-to-pixel math in a pure helper (`calendarLayout.ts`) with unit tests. Only one timer runs at a time, so blocks in a workspace never overlap; the helper still clamps defensively.

### 1.4 Tests

- [x] Repository: intervals across midnight, pause gaps, open intervals, deleted sessions excluded, breaks excluded from totals.
- [x] Aggregation under a DST time zone (run a dedicated test file with `TZ=America/New_York` through a separate npm script or Vitest project): the spring-forward day has 23 hours, the fall-back day has 25, and totals stay correct.
- [x] Layout helper: block positions, minimum visible height, clipping at day edges.
- [x] IPC payload validation and MCP schema tests.

### Acceptance criteria

- [x] A 25-minute session paused once shows as two blocks with a visible gap, at the correct local times.
- [x] A session from 23:30 to 00:20 shows on both days, and each day's total includes only its own part.
- [x] The month view shows correct daily totals for the last 90 days, matching Analytics for the same days.

---

## Phase 2: Goals

**Goal:** measurable yearly, monthly, and weekly goals with priority, deadline, logged progress, and visible standing.

### 2.1 Migration v7

```sql
CREATE TABLE goals (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  period_type TEXT NOT NULL CHECK (period_type IN ('week', 'month', 'year')),
  period_start TEXT NOT NULL,                 -- local YYYY-MM-DD, aligned to the period
  title TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 120),
  target_value REAL NOT NULL CHECK (target_value > 0 AND target_value <= 1000000),
  unit TEXT NOT NULL CHECK (length(trim(unit)) BETWEEN 1 AND 24),
  priority INTEGER NOT NULL CHECK (priority BETWEEN 1 AND 4),  -- Todoist API priority, 4 = P1
  deadline TEXT NOT NULL,                     -- local YYYY-MM-DD
  status TEXT NOT NULL CHECK (status IN ('active', 'completed', 'missed', 'dropped', 'carried')),
  completed_at TEXT,
  parent_goal_id TEXT REFERENCES goals(id),
  carried_from_goal_id TEXT REFERENCES goals(id),
  reviewed_at TEXT,                           -- set by a review; locks the goal
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT
);
CREATE INDEX goals_workspace_period ON goals(workspace_id, period_type, period_start) WHERE deleted_at IS NULL;
CREATE INDEX goals_workspace_updated ON goals(workspace_id, updated_at);

CREATE TABLE goal_progress_entries (
  id TEXT PRIMARY KEY,
  goal_id TEXT NOT NULL REFERENCES goals(id),
  amount REAL NOT NULL CHECK (amount > 0 AND amount <= 1000000),
  note TEXT CHECK (note IS NULL OR length(note) <= 280),
  recorded_on TEXT NOT NULL,                  -- local YYYY-MM-DD
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT
);
CREATE INDEX goal_progress_goal ON goal_progress_entries(goal_id) WHERE deleted_at IS NULL;
```

### 2.2 Validation (`src/shared/goalSchemas.ts`)

Shared zod schemas are used by IPC, services, MCP, and the renderer forms:

- [x] `GoalDraft`: `periodType`; `periodStart` (must be period-aligned, and the current or a future period); `title` (1–120 characters, trimmed); `targetValue` (greater than 0, at most 1,000,000, at most two decimals); `unit` (1–24 characters); `priority` (1–4); `deadline` (on or after `periodStart`, defaulting to the last day of the period); optional `parentGoalId`.
- [x] Parent rule: a weekly goal's parent is a monthly or yearly goal whose period contains the week. A monthly goal's parent is a yearly goal for the same year. Yearly goals have no parent. The parent must be in the same workspace and not deleted.
- [x] `ProgressEntryDraft`: `amount` (greater than 0, at most two decimals), optional `note` (at most 280 characters), and `recordedOn` (within the goal's period and not after today).
- [x] User-facing messages are written for the person, in the same style as `taskTemplateSchemas.ts`.

### 2.3 Main process

- [x] `GoalRepository`: create, update, soft delete (which also soft-deletes its progress entries in one transaction), get, list by period, and list by IDs. Every query excludes deleted rows.
- [x] `GoalProgressRepository`: add, soft delete, list by goal, and total by goal (`SUM(amount)` over non-deleted rows).
- [x] `GoalService`:
  - `list(workspaceId, { periodType, periodStart })` and `listCurrent(workspaceId, today)` return this week's, this month's, and this year's goals with their computed progress.
  - `create`, `update`, `delete`, `addProgress`, `removeProgress`.
  - After every progress change, recompute status in the same transaction: total at or above target means `completed` with `completed_at` set; below target means `active`. Reviewed goals are locked: edits, progress changes, and deletes are rejected with a clear message.
  - Editing the target recomputes status the same way.
  - Every method calls `workspaceService.assertUsableWorkspace`.
- [x] Derived view model (pure function in `src/shared/goalProgress.ts`): `progressValue`, `percent` (can exceed 100%), `remaining`, `isOverdue` (deadline before today and not completed), and `pace` (`ahead`, `on_track`, or `behind`, comparing percent with the elapsed share of the period).

### 2.4 IPC, preload, MCP

- [x] IPC channels: `goals:list-current`, `goals:list-period`, `goals:create`, `goals:update`, `goals:delete`, `goals:add-progress`, `goals:remove-progress`, and `goals:list-progress`. Each has a strict zod payload and UUID-validated IDs.
- [x] Preload methods with matching typed signatures.
- [x] MCP tools in `GoalMcpTools` (all require `workspace_id`, all validated, writes run immediately):
  - `goals_list` (read-only): period filter, or current periods by default.
  - `goal_create` and `goal_update` (write, not destructive).
  - `goal_add_progress` (write, not destructive, not idempotent).
  - `goal_delete` (write, `destructiveHint: true`). The description explains that its progress entries are removed too and that the goal can be restored from Supabase or a database copy.
- [x] Update `SKILL.md`, the MCP documentation, and the architecture tool inventory with the new tool count.

### 2.5 Renderer

Components in `src/renderer/src/modules/goals/`:

- [x] `GoalsPage`: sections for **This week**, **This month**, and **This year**, each with a period label and a **New goal** button. Goals are sorted by status (active first), then priority, then deadline. A period picker moves to past and future periods.
- [x] `GoalCard`: title, priority badge (reusing `PrioritySelect` colors), deadline (red when overdue), a progress bar with "3 / 4 posts (75%)", a pace label, and **+ Add progress**. A menu has Edit, View progress, and Delete. Delete uses the in-app confirm dialog.
- [x] `GoalEditorDialog`: period type, period (current or next), title, target number, unit (free text with suggestions: hours, sessions, tasks, pages, km, kg), priority, deadline (`DatePicker`, defaulting to the end of the period), and an optional parent goal select. Inline validation messages.
- [x] `AddProgressDialog`: amount, date (defaults to today), optional note, and a preview of the new total.
- [x] `GoalProgressHistory`: a list of entries with date, amount, and note, each removable. Read-only once the goal has been reviewed.
- [x] Home dashboard: a compact **Goals this week** card and a **Goals this month** card (top three by priority, with progress bars) linking to the Goals page.
- [x] Sidebar entry **Goals** (lucide `Target`) after Calendar. Add `'goals'` to `AppSection`.
- [x] Empty state: "Set your first goal" with an example ("Focus 20 hours this week").
- [x] Calendar integration: goal deadlines appear as all-day markers in the week and month views.

### 2.6 Tests

- [x] Schema validation: alignment, decimals, deadline rules, parent rules.
- [x] Repository on a temporary database: creating, listing by period, soft delete cascading to entries.
- [x] Service: automatic completion and reopening, locked goals after review, workspace scoping, assertion on archived workspaces.
- [x] Pace and overdue calculations at period edges.
- [x] MCP tool schemas and annotations.

### Acceptance criteria

- [x] A goal can't be saved without a numeric target and a unit.
- [x] Logging progress that reaches the target marks the goal completed immediately. Removing that entry reopens it.
- [x] This week's and this month's goals appear on the Goals page and the Home dashboard, sorted by priority then deadline.

---

## Phase 3: Reviews and alert bar

**Goal:** at the end of each week, month, and year, review that period's goals with a checklist. An alert bar prompts until the review is done.

### 3.1 Migration v8

```sql
CREATE TABLE period_reviews (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  period_type TEXT NOT NULL CHECK (period_type IN ('week', 'month', 'year')),
  period_start TEXT NOT NULL,
  period_end TEXT NOT NULL,                  -- exclusive local date
  goals_total INTEGER NOT NULL CHECK (goals_total >= 0),
  goals_completed INTEGER NOT NULL CHECK (goals_completed >= 0 AND goals_completed <= goals_total),
  completed_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT
);
CREATE UNIQUE INDEX period_reviews_unique ON period_reviews(workspace_id, period_type, period_start) WHERE deleted_at IS NULL;

CREATE TABLE period_review_items (
  id TEXT PRIMARY KEY,
  review_id TEXT NOT NULL REFERENCES period_reviews(id),
  goal_id TEXT NOT NULL REFERENCES goals(id),
  final_value REAL NOT NULL,
  target_value REAL NOT NULL,
  outcome TEXT NOT NULL CHECK (outcome IN ('done', 'not_done')),
  next_action TEXT CHECK (next_action IN ('carry', 'drop')),
  carried_goal_id TEXT REFERENCES goals(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  CHECK ((outcome = 'done' AND next_action IS NULL) OR (outcome = 'not_done' AND next_action IS NOT NULL))
);
```

### 3.2 Main process

- [x] `PeriodReviewRepository`: create a review with its items in one transaction, get by period, list history.
- [x] `ReviewService`:
  - `getDueReviews(workspaceId, now)` returns ended periods with at least one non-deleted goal and no review. Look-back limits keep it from flooding: the last 4 weeks, the last 3 months, and the last year. Older unreviewed periods stay reviewable from Goals history but don't raise the alert. Results are ordered week, then month, then year, oldest first.
  - `getReviewDraft(workspaceId, periodType, periodStart)` returns each goal with its final progress, target, and a suggested outcome (`done` when the target was reached).
  - `completeReview(workspaceId, input)` validates that every goal in the period appears exactly once and that each `not_done` item has a `carry` or `drop` action. In one transaction it:
    - writes the review and its items,
    - sets each goal's final status (`completed`, `missed`, `dropped`, or `carried`) and `reviewed_at`,
    - for `carry`, creates a new goal in the next period with the same title, unit, priority, and parent, a target equal to the remaining amount (rounded to two decimals, at least 0.01), a deadline at the end of the next period, and `carried_from_goal_id` set,
    - rejects a second review of the same period.
  - `listHistory(workspaceId, periodType, limit)` returns past reviews with their scores.
- [x] `ReviewScheduler` (GUI process only): sets a timer for the next local midnight and recomputes on `powerMonitor` `resume` and on workspace switch. When due reviews change, it sends a `reviews:due-changed` event to the window.

### 3.3 IPC, preload, MCP

- [x] IPC channels: `reviews:list-due`, `reviews:get-draft`, `reviews:complete`, `reviews:history`. Event: `reviews:due-changed`.
- [x] Preload: matching methods plus `onReviewsDueChanged(listener)`, following the `onFocusTimerState` pattern.
- [x] MCP: `reviews_list_due` (read-only). Completing a review stays in the app, because it records the person's own judgment.

### 3.4 Renderer

- [x] `ReviewAlertBar` in the app shell above page content, shown when the active workspace has due reviews and they haven't been hidden this launch. Text examples: "Your weekly review for Dec 14 – 20 is ready", or "3 reviews are ready" when there are several. Buttons: **Review now** and **Remind me later**. Hidden state is kept in memory, so it returns on the next launch.
- [x] `PeriodReviewDialog`: a step through the due reviews in order. Each step shows:
  - the period label and a summary ("4 of 6 goals completed"), updating live as boxes are ticked,
  - one row per goal: title, priority, progress against target ("3 / 4 posts"), and a **Done** checkbox, pre-ticked when the target was reached,
  - for unticked rows, a **Carry to next week / month / year** or **Drop** choice (required),
  - **Save review**, which moves to the next due review or closes.
- [x] Goals page: a **History** section with past reviews by period and their scores, and a **Review** button for older unreviewed periods.
- [x] Calendar: the week view header and month cells show the saved review score for reviewed periods (for example "4/6").
- [x] Reviewed goals show a "Reviewed" badge and are read-only.

### 3.5 Tests

- [x] Due detection at week, month, and year boundaries, including Sunday-to-Monday rollover and a year that ends mid-week.
- [x] App closed across a boundary: due reviews appear on next start.
- [x] Look-back limits.
- [x] Carry-over amount and the new goal's period and deadline; dropped and missed statuses; duplicate review rejected.
- [x] Items validation: a missing goal, a duplicate goal, or a missing action is rejected.

### Acceptance criteria

- [x] On the first launch after Sunday ends, the alert bar shows the weekly review. Completing it removes the bar and saves the score.
- [x] When a week and a month end together, both reviews are offered in order: week, then month.
- [x] "Remind me later" hides the bar until the next launch only.

---

## Phase 4: Supabase backup sync

**Goal:** upload all app-owned data to Supabase automatically and on demand, with no duplicates, no lost changes, and no credential exposure.

### 4.1 Dependencies

- [x] Add `pg` and `@types/pg`. It's pure JavaScript, so no Electron rebuild is needed.
- [x] Add `@electric-sql/pglite` as a dev dependency, to run remote SQL tests against an in-process Postgres on macOS, Windows, and Linux CI without Docker.
- [x] `RemoteStore` and the remote readers depend on a small `SqlClient` interface (`query(text, params)` and `transaction(fn)`). `PgSqlClient` implements it for production and a PGlite adapter implements it in tests, so the same SQL runs in both.

### 4.2 Credential and connection (`SupabaseConnectionService`)

- [x] Store the connection string under a new global settings key `supabase_connection` (extend `SettingKey`). Plain text at rest, consistent with the existing credential rule. Read and written only in the main process.
- [x] Validation on save: the scheme is `postgres://` or `postgresql://`; host, user, password, and database are present; length is at most 2,048. `sslmode=disable` and `sslmode=allow` are rejected.
- [x] TLS is always on with certificate verification. Bundle Supabase's root CA certificate (downloadable from the project's database settings) in `extraResources` and trust it alongside the system CAs. Never set `rejectUnauthorized: false`.
- [x] Setup guidance in the UI and README: use the **Session pooler** connection string from the Supabase **Connect** panel, because it works on IPv4 networks. The transaction pooler (port 6543) isn't supported.
- [x] The renderer receives only `{ configured, host, database, lastTestedAt }`, never the string or the password.
- [x] **Test connection** connects, runs `SELECT 1`, checks the remote schema version, and returns a safe result.
- [x] **Disconnect** removes the stored string after confirmation. Local data and Supabase data are both kept.
- [x] Error sanitizing: map `pg` errors to fixed messages (authentication failed, host not found, timed out, TLS failed, project paused or unavailable, permission denied, remote schema too new). Never include raw error text, connection details, or SQL values in messages or logs.
- [x] Pool settings: at most 2 connections, 10-second connection timeout, 30-second `statement_timeout`, 30-second idle timeout. The pool is closed on disconnect and on app quit.

### 4.3 Remote schema (`RemoteSchemaMigrator`)

- [x] All objects live in a dedicated `dayplan` schema, with ordered migrations recorded in `dayplan.schema_migrations`.
- [x] Migrations run inside a transaction holding `pg_advisory_xact_lock`, so two devices can't migrate at once.
- [x] If the remote version is newer than this app knows, sync stops with "Update Dayplan to keep syncing".
- [x] Remote tables mirror the synced local tables with Postgres types (`uuid`, `timestamptz`, `date`, `numeric(12,2)`, `jsonb` for template tasks), the same `CHECK` constraints, and foreign keys declared `DEFERRABLE INITIALLY DEFERRED` so batch order can't fail a sync.
  - `dayplan.workspaces`, `dayplan.task_templates`, `dayplan.focus_sessions`, `dayplan.focus_intervals`, `dayplan.goals`, `dayplan.goal_progress_entries`, `dayplan.period_reviews`, `dayplan.period_review_items`.
  - Each table also has `source_device_id uuid` and `synced_at timestamptz DEFAULT now()`.
  - `dayplan.devices (id, platform, app_version, first_seen_at, last_sync_at)`.
  - `dayplan.meta (key, value)`, holding a `project_marker` UUID used to detect a different or reset project.
- [x] Security: enable row-level security on every `dayplan` table with no policies, and revoke all rights from `anon` and `authenticated`. Don't add `dayplan` to the Supabase Data API's exposed schemas. The README includes optional SQL for a dedicated `dayplan_sync` role with rights only on the `dayplan` schema, for people who'd rather not use the `postgres` user.

### 4.4 Local change tracking: migration v9

A trigger-based outbox records every change from any process (GUI, MCP stdio) with no application code path able to skip it:

```sql
CREATE TABLE sync_outbox (
  table_name TEXT NOT NULL,
  row_id TEXT NOT NULL,
  change_seq INTEGER NOT NULL,
  PRIMARY KEY (table_name, row_id)
);
CREATE TABLE sync_sequence (id INTEGER PRIMARY KEY CHECK (id = 1), value INTEGER NOT NULL);
CREATE TABLE sync_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  device_id TEXT NOT NULL,
  project_marker TEXT,
  remote_schema_version INTEGER,
  initial_sync_completed_at TEXT,
  last_attempt_at TEXT,
  last_success_at TEXT,
  last_error_code TEXT,
  consecutive_failures INTEGER NOT NULL DEFAULT 0
);
```

- [x] An `AFTER INSERT` and an `AFTER UPDATE` trigger on each synced table increment `sync_sequence` and upsert `(table_name, row_id, change_seq)` into `sync_outbox`.
- [x] The `focus_sessions` update trigger fires only on `UPDATE OF status, actual_seconds, target_seconds, ended_at, updated_at, deleted_at`, so 10-second heartbeats don't churn the outbox.
- [x] The migration enqueues every existing row once (the initial backfill) and creates the `sync_state` row with a new `device_id`.
- [x] Because deletes are soft, there are no `DELETE` triggers. A hard delete in a synced table is a bug, and a test guards against it.

### 4.5 Sync engine (`SyncService`)

One run:

1. Skip if a run is already in progress (in-process mutex) or no connection is configured.
2. Connect. Run remote migrations if they're pending. Compare `dayplan.meta.project_marker` with the local `sync_state.project_marker`:
   - remote empty: write a new marker and re-enqueue everything (first sync to a fresh project),
   - different marker: stop and ask in Settings whether to upload everything to this project.
3. Read up to 500 outbox entries ordered by `change_seq`, keeping each row's `change_seq`.
4. Load the current local rows for those IDs. Filter out ones not ready yet: focus sessions that are `running` or `paused`, and intervals of those sessions. They stay in the outbox.
5. In one remote transaction, upsert in foreign-key order (workspaces → templates → focus sessions → intervals → goals → progress entries → reviews → review items):

   ```sql
   INSERT INTO dayplan.goals (...) VALUES (...)
   ON CONFLICT (id) DO UPDATE SET ... , synced_at = now()
   WHERE dayplan.goals.updated_at < EXCLUDED.updated_at;
   ```

   Equal timestamps are a no-op, so repeated uploads are harmless. A remote row that's newer than local isn't overwritten and is counted as a conflict for the difference check.
6. Commit, then delete each uploaded outbox entry **only if its `change_seq` is unchanged**. A row edited during the upload stays queued.
7. Repeat until nothing eligible remains. Update `sync_state` and `dayplan.devices.last_sync_at`.
8. On failure: roll back the remote transaction, keep the outbox, record a sanitized error code, and increase `consecutive_failures`.

Run result: `{ uploaded: Record<table, number>, skippedActive: number, conflicts: number, remaining: number, durationMs }`.

### 4.6 Scheduling (`SyncScheduler`, GUI process only)

- [x] Run about 10 seconds after startup.
- [x] Run 30 seconds after an in-process change notification. Services publish a lightweight "local data changed" event after writes; it's debounced.
- [x] Poll every 5 minutes, to pick up writes from the MCP stdio process.
- [x] Back off exponentially after failures (30 seconds, doubling, up to 15 minutes). **Sync now** bypasses the backoff.
- [x] Skip runs while `net.isOnline()` is false, and run immediately when the connection returns.
- [x] Never delay app quit for sync. Pending changes stay in the outbox for the next launch.
- [x] Push sync status to the renderer with a `sync:status` event.

### 4.7 IPC and preload

- [x] Channels: `sync:get-connection-status`, `sync:save-connection` (`{ connection_string }`), `sync:test-connection`, `sync:disconnect`, `sync:run-now`, `sync:get-status`, `sync:confirm-project-upload`. Event: `sync:status`.
- [x] The connection string travels only renderer → main, once, on save. No IPC response ever contains it.
- [x] No MCP tools for sync.

### 4.8 Renderer: Settings › Backup and sync

- [x] `SupabaseSyncCard` in `SettingsPage`:
  - not connected: a password-type input for the connection string, help text pointing to the Session pooler string, and **Test connection** and **Save**,
  - connected: the host and database, **Sync now**, **Check differences** (Phase 5), and **Disconnect** (confirm dialog).
- [x] Status line: "Last synced 2 min ago", "Syncing…", "Offline, changes will upload when you're back online", "3 changes waiting", or a sanitized error with **Try again**.
- [x] A different-project prompt with **Upload everything to this project** or **Cancel**.
- [x] A small sync status indicator in the sidebar footer: a dot for synced, syncing, waiting, or error. Clicking it opens Settings.

### 4.9 Tests

- [x] `SyncOutboxRepository`: triggers enqueue inserts and updates from any connection, heartbeat-only updates don't enqueue, and the backfill enqueues every existing row.
- [x] `SyncService` against PGlite with the real remote migrations:
  - the first sync uploads everything and a second sync uploads nothing,
  - an edit uploads once and remote keeps the newer version,
  - an older local version doesn't overwrite a newer remote row and counts as a conflict,
  - running and paused sessions wait, then upload after finishing,
  - a row edited mid-upload stays queued,
  - a failure mid-batch rolls back remote changes and keeps the outbox,
  - soft deletes reach remote.
- [x] `SupabaseConnectionService`: validation, the `sslmode` rejection, sanitized errors, and that the string never appears in any IPC response or error (a test scans every response).
- [x] `RemoteSchemaMigrator`: ordered, rerunnable, and refuses a newer remote version.
- [x] Optional CI job on `ubuntu-latest` with a `postgres:17` service container that runs the same suite against a real Postgres server through `pg`.

### Acceptance criteria

- [x] Connecting a fresh Supabase project uploads all existing templates, focus history, goals, progress, and reviews. A second **Sync now** uploads nothing. *(Checked against a private Postgres 18 server over verified TLS, not a real Supabase project.)*
- [x] A finished focus session reaches Supabase within about a minute while online. *(29 seconds in the packaged test app, same server.)*
- [x] With the network off, the app works normally, changes wait, and they upload automatically when the network returns.
- [x] No log line, error, IPC response, or MCP output contains the connection string or password.

---

## Phase 5: Difference check and Supabase view

**Goal:** prove local and Supabase match, and browse Supabase data read-only.

### 5.1 Difference check (`SyncDifferenceService`)

- [x] For each synced table, read `(id, updated_at, deleted_at)` from local SQLite and from Supabase, paged by ID in chunks of 10,000.
- [x] Classify every ID:
  - **Matching**: same `updated_at` and `deleted_at`,
  - **Waiting to upload**: differs, but the row is in the outbox (not a problem),
  - **Missing in Supabase**: local only and not queued (a problem),
  - **Only in Supabase**: remote only (written elsewhere, or a different project),
  - **Supabase is older**: local newer and not queued (a problem),
  - **Supabase is newer**: remote edited outside Dayplan.
- [x] Result per table: counts per category plus up to 50 sample IDs per problem category, with a total for the whole run and a `checkedAt` time.
- [x] **Queue for upload** re-enqueues every row reported as missing or older, then runs a sync. Rows only in Supabase, or newer there, are reported but never changed in this phase.
- [x] IPC: `sync:check-differences` and `sync:repair-differences`. Results contain IDs, counts, and table names only, with no record contents.

### 5.2 Read sources

- [x] `ReadSource = 'local' | 'supabase'`. Read IPC channels for the calendar, goals (current, period, progress), review history, templates list, and focus analytics accept an optional `source`, defaulting to `local`.
- [x] Write channels don't accept `source`, so a write can only ever go to local SQLite.
- [x] `RemoteReadRepositories` implement the same read interfaces as the local repositories (`FocusIntervalReader`, `GoalReader`, `ReviewReader`, `TemplateReader`). They return the same shared types and reuse `focusAggregation.ts` and `goalProgress.ts`, so numbers are computed by the same code.
- [x] Remote reads run in `BEGIN READ ONLY` transactions with a 10-second statement timeout and are scoped by `workspace_id`.
- [x] Every remote row is validated with the shared zod schemas before use, like any other external API response. Invalid rows are skipped and reported as a data error instead of crashing the view.
- [x] Workspace lookup in Supabase mode uses the same workspace ID. A workspace that hasn't synced yet shows "This workspace hasn't been backed up yet".

### 5.3 Renderer

- [x] `DataSourceSwitch` (Local / Supabase) in the page header of Calendar, Goals, Tools › Task templates, and Analytics (focus charts). It's hidden when no connection is configured.
- [x] `ReadOnlySourceBanner` in Supabase mode: "Viewing Supabase backup (read-only), last synced 3 min ago".
- [x] In Supabase mode, all create, edit, delete, add-progress, review, and run-template controls are hidden, and the alert bar is suppressed.
- [x] Analytics in Supabase mode: focus charts come from Supabase. Todoist completion charts are labelled "From Todoist" because Todoist remains their source.
- [x] `SyncDifferenceDialog`: an "Everything matches" state, or a table of categories per table with expandable sample IDs, plus **Queue for upload** and **Check again**.
- [x] Offline or error in Supabase mode shows a retry state and a **Switch to Local** button.

### 5.4 Tests

- [x] The difference service against PGlite: each category is produced correctly, pending rows aren't reported as problems, and repair re-enqueues only missing and older rows.
- [x] Remote readers return results identical to local readers for the same synced data (calendar ranges, goal progress, review history).
- [x] A write attempted while viewing Supabase isn't possible: write channels reject unknown keys, including `source`.

### Acceptance criteria

- [x] After a sync, **Check differences** reports "Everything matches".
- [x] Deleting a row directly in Supabase is reported as missing in Supabase, and **Queue for upload** restores it. *(Same server.)*
- [x] The Calendar, Goals, Templates, and focus Analytics screens show identical numbers in Local and Supabase modes after a sync. *(Same server. Analytics was checked in the development build.)*

---

## Phase 6: Hardening, documentation, and release

### 6.1 Documentation

- [x] `AGENTS.md`: add Calendar, Goals, Reviews, and Supabase backup to the product rules. Allow the Supabase connection string as a second credential stored plain text in global `settings`, main process only, never in MCP, logs, or errors. Record the read-only Supabase view and the upload-only sync rule.
- [x] `CODE_STANDARDS.md`: soft-delete and outbox rules for synced tables, and "remote reads are read-only transactions".
- [x] `ARCHITECTURE.md`: new modules, the processes that sync, data flow, remote schema, and the updated MCP tool inventory and count.
- [x] `README.md`: Supabase setup (create a project, copy the Session pooler string, optional dedicated role SQL, what's uploaded and what isn't), plus the calendar and goals features.
- [x] `SKILL.md` and MCP docs: the new goal, calendar, and review tools, with examples.
- [x] `DESKTOP_IMPLEMENTATION_PLAN.md`: current state and the release checklist additions below.

### 6.2 Verification

- [x] `npm run typecheck`, `npm test`, and `npm run build` pass after each phase.
- [x] The DST test script passes.
- [x] Rehearse migrations v6–v9 against a disposable copy of a real database, and confirm the original file is untouched.
- [x] CI on macOS and Windows packages the app. The optional Linux Postgres job passes.

### 6.3 Packaged-app checklist (macOS and Windows)

- [ ] Calendar: day, week, and month render correctly at compact (860 px) and wide window sizes, in light and dark mode, and a running session grows live. *(macOS done. Windows not verified.)*
- [ ] Goals: create, add progress, auto-complete, delete, and the Home cards. *(macOS done. The Home cards were checked in the development build, because Home needs a Todoist connection. Windows not verified.)*
- [ ] Reviews: set the system date past a period end (or use a test build with an injected clock), check that the alert bar appears, complete a review, and check the carry-over. *(macOS done with fake data holding ended, unreviewed periods, instead of changing the system date. Windows not verified.)*
- [ ] Sync against a dedicated test Supabase project (never a production project with real data from someone else): *(Every step passed in the packaged macOS test app against a private Postgres server. A real Supabase project is not verified.)*
  - the first sync, and a second sync uploading nothing,
  - finishing a focus session, then seeing it in Supabase within about a minute,
  - the network off and back on,
  - force-quitting mid-sync, then relaunching and seeing the sync complete with no duplicates,
  - the difference check is clean, and a deliberate remote deletion followed by a repair works,
  - Supabase mode shows the same numbers, and nothing can be edited.
- [ ] Windows: TLS verification succeeds with the bundled CA, and there are no certificate prompts. *(Not verified.)*
- [ ] Existing behavior unchanged: tray countdown, close to tray, notifications, sleep pause, and quit saving the session. *(macOS done, except that the tray icon and a real system sleep were not checked by eye: sleep was simulated. Windows not verified.)*

---

## Cross-cutting requirements

**Security**

- Every new IPC handler validates the sender and uses a strict zod schema.
- No generic SQL, network, or filesystem access reaches the renderer or MCP.
- Credentials stay in the main process. Errors are mapped to fixed, sanitized messages.

**Privacy**

- No goal titles, notes, or template contents in logs.
- The difference check returns IDs and counts only.

**Performance**

- Local queries are bounded: the calendar spans at most 43 days, and sync batches are 500 rows.
- Remote calls are asynchronous and never block the UI or the timer.
- The calendar re-renders from one range query.

**Accessibility**

- Every new control is keyboard-reachable and labelled.
- Calendar blocks and progress bars have text equivalents.

**Design system**

- Reuse the existing `ui/*` primitives, `PageHeader`, `MetricTile`, `EmptyState`, `PrioritySelect`, `DatePicker`, the confirm dialog, and the theme tokens.
- No second component system and no calendar library.

**Time**

- Store instants as UTC ISO strings and periods and calendar days as local date strings.
- All date math goes through `period.ts` and `focusAggregation.ts`.

**Testing**

- Temporary SQLite databases and PGlite only, with no production credentials anywhere in tests.

---

## Risks and mitigations

| Risk | Mitigation |
|---|---|
| Daylight-saving and time-zone changes shift blocks or totals | Build days from date components, store periods as local dates, and run dedicated DST tests. |
| A sync partially fails | Each batch is one remote transaction, outbox entries are removed only after commit and only if unchanged, and every upsert is idempotent. |
| Writes from the MCP process are missed | Database triggers capture every write regardless of process, and a 5-minute poll uploads them. |
| Heartbeats flood the outbox | The update trigger ignores heartbeat-only changes. |
| The Supabase free plan pauses an inactive project | Show a specific "project paused" error. Local use is unaffected, and changes wait in the outbox. |
| The user points sync at a different project | The project marker check asks before uploading everything. |
| Supabase data is edited outside Dayplan | It's never overwritten by an older local copy and is reported by the difference check. Two-way sync (later) handles it fully. |
| Credential leakage | Main process only, sanitized errors, a test scanning all IPC responses, and no MCP access. |
| Remote schema drift between app versions | Versioned remote migrations under an advisory lock, and a refusal to sync against a newer schema. |
| `App.tsx` grows into a God component | Extract `AppPageRouter` and keep each module's state in its own page and hooks. |
| History becomes large | Indexed range queries, paged difference checks, and batched uploads. Years of data stay in the tens of thousands of rows. |

---

## Later (not in this plan)

- **Two-way sync:** done for goals and progress; see "Sync with Supabase" in [ARCHITECTURE.md](ARCHITECTURE.md). For the other tables: download remote changes using the same `updated_at` and `deleted_at` rules, with newer-wins conflict handling and tombstones. Other apps writing to Supabase must use UUIDs, set `updated_at` on every change, and soft-delete.
- **Link focus sessions to a Todoist task or goal**, so calendar blocks show what was worked on and goals can count focus hours automatically.
- **Daily focus target and streaks.**
- **Planned time blocks** on the calendar, compared with actual focus.
- **Completed Todoist tasks** on the calendar.
- **CSV export.**
- A configurable week start day.
