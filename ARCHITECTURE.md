# Dayplan Architecture

## Product

Dayplan is a local-first Electron productivity app for macOS and Windows. Todoist is the connected task service, and Supabase is an optional backup for data Dayplan owns. The interface, local MCP server, and future AI features use the same application services.

## Runtime

- Electron 44, React 19, TypeScript strict mode, and Vite.
- shadcn/ui composition built with Radix primitives and Tailwind CSS.
- SQLite through `better-sqlite3`, isolated behind database and repository classes.
- Todoist REST API v1 over `fetch`.
- Optional Supabase backup over the Postgres protocol with `pg`. It is pure JavaScript and needs no native rebuild.
- The owner profile is local to the device. Each workspace has its own Todoist token and focus defaults; credential reads and writes stay in main-process services, and the renderer receives configured status only.
- MCP uses the official TypeScript SDK. The existing stdio process and opt-in Streamable HTTP listener share the same tools and application services as the GUI.

## Module boundaries

```text
React renderer
  └── typed preload bridge
        └── Electron main / IPC controller
              ├── workspace, task, template, dashboard, settings, focus timer services
              ├── calendar, goal, and review services
              ├── Todoist REST client
              ├── SQLite repositories for settings, profile, templates, focus, goals, and reviews
              ├── backup: change queue, sync engine and scheduler, difference check
              │     └── Supabase (dayplan schema): upload, and read-only readers
              ├── native tray and desktop notifications
              └── MCP transport and tool registry
                    └── same task application services as UI
```

### Renderer and preload

React components own view state and interaction only. They call specific methods exposed with `contextBridge`. The renderer has no Node integration and cannot access SQLite, credentials, arbitrary IPC channels, the filesystem, or the shell. Main-process handlers validate their sender and payload.

### Application services and Todoist

`TaskApplicationService` implements task validation and operations. `TodoistApiClient` owns authentication, request construction, cursor pagination, API decoding, and safe errors. UI IPC and MCP tools call the same service. Todoist remains the source of truth; task-list views refresh from the API.

`WorkspaceApplicationService` owns workspace lifecycle, profile updates, setup completion, and active-workspace selection. UI IPC resolves the current workspace for task and focus requests; MCP tools require an explicit workspace ID so concurrent requests cannot inherit the GUI selection. Workspaces do not partition a Todoist account's remote tasks; reusing a token shows the same account in both spaces.

The task surface supports list, get, completed-task history by completion-time range, create, partial update, complete, reopen, delete, and Today reordering, plus project and label discovery. Task composition uses Inbox by default, due date, priority, labels, and description. The Dashboard shows current counts and upcoming tasks; the separate Analytics screen uses current active tasks and up to 90 days of Todoist completion-history records. Priority/project workload summaries use the active-task snapshot, while weekday averages and period comparisons use actual completion dates. No older task history is inferred from the current snapshot. Task lists start in Todoist's returned order; renderer-only sorting and grouping (`src/renderer/src/lib/taskSorting.ts`) never writes to Todoist. Today drag reordering is available only in Todoist order and writes through the task application service.

`TaskTemplateService` validates and runs locally saved task lists through `TaskApplicationService.createTask`. `TaskTemplateRepository` stores definitions in SQLite, scoped by workspace. The in-app Tools registry exposes the `task-templates` view through narrow preload methods; it is separate from the MCP tool registry. The editor uses one input and a color-coded priority selector per task, with add/remove controls. The shared `PrioritySelect` also serves the task composer. Template tasks are `{ content, priority }` records using Todoist API priorities 1–4; shared runtime schemas validate IPC drafts, application-service writes, and persisted task definitions. Migration v5 upgrades legacy title arrays to records with API priority 1 (P4 Normal), preserving template IDs, timestamps, and task order in a transaction. The run dialog starts without a date and requires the user to choose one. `runTaskTemplate(templateId, dueDate)` sends a strict `{ template_id, due_date }` IPC payload; both IPC and the template service require a valid `YYYY-MM-DD` date. Each run creates fresh tasks with the saved `content` and `priority` and the chosen `due_date` in Todoist Inbox, and reports partial progress if Todoist stops accepting new tasks. Dates belong to each run and do not change the saved template definition.

### Focus timer

`FocusTimerService` in the Electron main process is the timer authority. The Focus screen, tray menu, and preload IPC call that service; the renderer receives validated snapshots and does not own countdown logic. Focus sessions support 1–240 minutes and breaks support 1–120 minutes. Users can change the remaining time of an active session; pause/resume, early end, completion notifications with audible alerts, and automatic pause on system suspend are also supported. macOS uses the native Glass notification sound; Windows uses the system notification sound. Closing the window hides the app in the tray; explicitly quitting ends and saves the active session.

`FocusSessionRepository` persists workspace-owned sessions and their running intervals in SQLite. Each resume creates a new interval, which allows pause time to be excluded. Daily focus totals are computed from interval overlap with local calendar days, so intervals crossing midnight count on both dates; Analytics and Focus can read 7, 30, or 90 days, including zero-value days, and the hourly chart derives 24 local-hour buckets for the current day from the same intervals. Recent focus periods can be compared with the immediately preceding period. Break intervals remain in history but are excluded from focus-time totals. A 10-second heartbeat lets startup recovery pause an interrupted run without counting the time Dayplan was not running. One device-wide active timer remains pinned to its originating workspace; the UI keeps it visible after switching workspaces and directs the user back to its owner.

The tray is created in the Electron main process. On macOS, a template icon displays the countdown next to it; on Windows, the countdown is available in the tray hover text and context menu. The countdown is recomputed from timestamps rather than decrementing a counter, which handles timer drift and sleep reliably. Native macOS notifications require a code-signed app; unsigned development builds may not deliver them.

### Calendar

`FocusCalendarService` returns every local day in a range of up to 43 days, with totals and one block per active interval. Blocks are split at local midnight. `src/shared/period.ts` and `src/shared/focusAggregation.ts` hold the date rules and are the only place that computes days, periods, and totals; daylight-saving days have 23 or 25 hours. The renderer draws the month, week, and day views with `calendarLayout.ts` and no calendar library. Goal deadlines and saved review scores appear as markers.

### Goals and reviews

`GoalService` owns goal rules. A goal belongs to one week, month, or year and has a target, unit, priority, and deadline. Progress is the sum of its entries, and the status follows it: reaching the target completes the goal, and removing progress reopens it. A goal can support a parent whose longer period overlaps its own, so a week that spans two months can support either. The period can't change once a goal has progress or child goals.

`ReviewService` finds ended periods that have goals and no review. The alert covers recent periods; older ones stay available in the Goals history. Completing a review, with its items, statuses, and carried goals, is one transaction. An unfinished goal is carried, with a new goal for the remaining amount in the next open period, or dropped, which records it as missed when it had progress. `ReviewScheduler` checks again at local midnight, after sleep, and after changes. It runs only in the app with a window.

### Backup to Supabase

SQLite is always the main copy. Every feature reads and writes it first, and the backup never changes it.

1. Triggers on the eight synced tables add each inserted or updated row to `sync_outbox` with a rising change number. This also catches writes from the MCP stdio process. Timer heartbeats are ignored.
2. `SyncScheduler` runs 10 seconds after launch, 30 seconds after a change, every 5 minutes, when the connection returns, and on **Sync now**. After a failure it waits 30 seconds, doubling up to 15 minutes. Only the app with a window syncs. Quitting never waits for it.
3. `SyncService` reads up to 500 queued rows with the queued parents they need, skips a timer that is still active, and uploads them in one transaction. A row replaces the remote one only if its `updated_at` is later; a newer remote row is left alone and counted as a conflict.
4. After the commit, a queue entry is removed only if the row didn't change again meanwhile. An interrupted run loses nothing, and repeating it is harmless.

`RemoteSchemaMigrator` creates and upgrades the private `dayplan` schema under an advisory lock and refuses a newer version. Its tables mirror the local ones, with row-level security, no policies, and no rights for the public API roles. `dayplan.meta` holds a project marker. A project with another marker needs the person's confirmation before anything is uploaded.

`SyncDifferenceService` compares IDs, `updated_at`, and `deleted_at` on both sides and can queue missing or older rows again. Its report never contains record contents.

`ReadSourceSelector` gives read services either the local readers or the Supabase readers. Both return the same records to the same calculations. Supabase readers use read-only transactions with a 10-second limit and validate every row. Write channels don't accept a source, so writes always go to SQLite. The MCP tools read local data only.

### App identity

`AppIdentity` picks the app's name, data folder, and MCP port before the single-instance lock and before any database opens. Only the production package uses `DayPlan` and port 47631. Development runs and `package:test:*` builds use `DayPlan Test` and port 47632. Anything unclear falls back to the test identity.

### SQLite and secrets

The app opens `dayplan.sqlite3` below Electron's per-user `userData` path and applies ordered migrations. Each migration runs in its own transaction, and a database from a newer app version is refused without changes. Global `settings` stores appearance, the opt-in MCP HTTP enabled flag, and the Supabase connection string. `workspaces` stores names and archive/setup state; `owner_profile` stores the local display name; `workspace_settings` stores each workspace's Todoist token and focus/break duration preferences. `task_templates` stores workspace-owned template definitions; migration v4 creates this table. Migration v6 adds change and deletion times, v7 goals, v8 reviews, and v9 the upload queue and sync state. Tokens and the connection string are stored directly as UTF-8 bytes and are plain text at rest in the local database. Supabase connections always use TLS with certificate checks, against the standard authorities and the bundled Supabase root certificate (valid until April 2031). The renderer receives only the host and database name, and errors use fixed messages. Credential reads and writes stay in the main process, and the renderer receives configured status rather than the saved value. Migration v3 moves legacy token and focus preferences to the default workspace and preserves focus history and IDs. A fresh install enters onboarding; an upgrade opens its migrated workspace without forcing token re-entry.

### MCP

The MCP server runs with `--mcp` in a hidden Electron process and speaks stdio through the official TypeScript SDK. The optional HTTP server uses the SDK Streamable HTTP handler and Node adapter at `http://127.0.0.1:47631/mcp`. Settings persists its default-off enabled preference; the listener starts with the GUI when enabled and stops on disable or app exit. It binds only to loopback and uses the SDK Host and Origin validation guards. It has no authentication, so local processes may read and change tasks, goals, and the timer.

Both transports register the same twenty-six tools: one read-only workspace discovery tool, ten Todoist task/project/label/completed-history tools, eight focus timer/statistics tools, one calendar tool, five goal tools, and one due-review tool. Sync and completing a review have no tools. Every other tool requires a `workspace_id`; archived or unknown workspaces fail closed. Completed history accepts an inclusive `since` and exclusive `until` UTC timestamp range, bounded to three calendar months. Validated task writes and focus timer controls execute immediately. Only permanent task deletion uses a Dayplan confirmation, which explains that Todoist also deletes subtasks. A stdio helper shares the SQLite session repository; while the GUI is open, its main-process service observes those changes and updates the tray, renderer, and notifications. Inputs are schema-validated and bounded. HTTP startup failure, including an occupied port, leaves the GUI available and is shown in Settings. Stdio protocol output stays on stdout; diagnostics are sent to stderr.

### Settings

Settings provides System, Light, and Dark appearance choices stored globally, owner-name editing, and workspace rename/archive/restore. The selected workspace has its own Todoist token flow, including save, replace, remove, configured status, and connection test, plus its focus defaults. Backup and sync connects Supabase, shows its status, runs a sync or a difference check, and disconnects; it is global to all workspaces. The persisted MCP HTTP toggle is also global and controlled through narrow sender-validated preload/IPC methods; the renderer receives status but no generic server or IPC access. The renderer applies appearance immediately and follows operating-system changes while System is selected. First-run onboarding collects the owner name, first workspace name, optional Todoist connection, and workspace focus defaults; incomplete setup resumes from the first missing step.

## Data locations

Electron chooses a per-user application data directory through `app.getPath('userData')` on both platforms. The folder is `DayPlan` for the installed app and `DayPlan Test` for development and test builds. The database file is `dayplan.sqlite3` within that directory. No `.env` file or separate credential file is used.

## Performance and reliability

- Network and SQLite operations stay outside React render functions.
- Countdown display updates are driven by one main-process timer service and do not keep a renderer interval alive while the window is hidden.
- The renderer remains sandboxed and the main event loop is not used for long synchronous work except bounded SQLite queries.
- Calendar queries cover at most 43 days, uploads 500 rows at a time, and the difference check pages through IDs.
- Paginated Todoist requests detect repeated cursors and have request timeouts.
- Screens include loading, empty, and error states. Analytics charts show their source and refresh time.
- Analytics comparisons are limited to prior 7- or 30-day periods available inside the 90-day history window; a full 90-day view has no prior comparison period.
- Release readiness requires Electron ABI rebuilds, tests, and package verification on macOS and Windows.

## Release status

Windows packaging and release verification are still pending. See the [desktop implementation plan](DESKTOP_IMPLEMENTATION_PLAN.md) for current progress and remaining work.
