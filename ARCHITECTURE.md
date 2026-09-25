# Dayplan Architecture

## Product

Dayplan is a local-first Electron productivity app for macOS and Windows. Todoist is the first and currently only connected service. The interface, local MCP server, and future AI features use the same application services.

## Runtime

- Electron 44, React 19, TypeScript strict mode, and Vite.
- shadcn/ui composition built with Radix primitives and Tailwind CSS.
- SQLite through `better-sqlite3`, isolated behind database and repository classes.
- Todoist REST API v1 over `fetch`.
- The owner profile is local to the device. Each workspace has its own Todoist token and focus defaults; credential reads and writes stay in main-process services, and the renderer receives configured status only.
- MCP uses the official TypeScript SDK. The existing stdio process and opt-in Streamable HTTP listener share the same tools and application services as the GUI.

## Module boundaries

```text
React renderer
  └── typed preload bridge
        └── Electron main / IPC controller
              ├── workspace, task, template, dashboard, settings, focus timer services
              ├── Todoist REST client
              ├── SQLite global settings, workspace settings, profile, template, focus-session, and interval repositories
              ├── native tray and desktop notifications
              └── MCP transport and tool registry
                    └── same task application services as UI
```

### Renderer and preload

React components own view state and interaction only. They call specific methods exposed with `contextBridge`. The renderer has no Node integration and cannot access SQLite, credentials, arbitrary IPC channels, the filesystem, or the shell. Main-process handlers validate their sender and payload.

### Application services and Todoist

`TaskApplicationService` implements task validation and operations. `TodoistApiClient` owns authentication, request construction, cursor pagination, API decoding, and safe errors. UI IPC and MCP tools call the same service. Todoist remains the source of truth; task-list views refresh from the API.

`WorkspaceApplicationService` owns workspace lifecycle, profile updates, setup completion, and active-workspace selection. UI IPC resolves the current workspace for task and focus requests; MCP tools require an explicit workspace ID so concurrent requests cannot inherit the GUI selection. Workspaces do not partition a Todoist account's remote tasks; reusing a token shows the same account in both spaces.

The task surface supports list, get, completed-task history by completion-time range, create, partial update, complete, reopen, delete, and Today reordering, plus project and label discovery. Task composition uses Inbox by default, due date, priority, labels, and description. The Dashboard shows current counts and upcoming tasks; the separate Analytics screen uses current active tasks and up to 90 days of Todoist completion-history records. Priority/project workload summaries use the active-task snapshot, while weekday averages and period comparisons use actual completion dates. No older task history is inferred from the current snapshot. Task lists retain Todoist's returned order; Today drag reordering writes through the task application service.

`TaskTemplateService` validates and runs locally saved task lists through `TaskApplicationService.createTask`. `TaskTemplateRepository` stores definitions in SQLite, scoped by workspace. The in-app Tools registry exposes the `task-templates` view through narrow preload methods; it is separate from the MCP tool registry. Each run creates fresh tasks in Todoist Inbox and reports partial progress if Todoist stops accepting new tasks.

### Focus timer

`FocusTimerService` in the Electron main process is the timer authority. The Focus screen, tray menu, and preload IPC call that service; the renderer receives validated snapshots and does not own countdown logic. Focus sessions support 1–240 minutes and breaks support 1–120 minutes. Users can change the remaining time of an active session; pause/resume, early end, completion notifications with audible alerts, and automatic pause on system suspend are also supported. macOS uses the native Glass notification sound; Windows uses the system notification sound. Closing the window hides the app in the tray; explicitly quitting ends and saves the active session.

`FocusSessionRepository` persists workspace-owned sessions and their running intervals in SQLite. Each resume creates a new interval, which allows pause time to be excluded. Daily focus totals are computed from interval overlap with local calendar days, so intervals crossing midnight count on both dates; Analytics and Focus can read 7, 30, or 90 days, including zero-value days, and the hourly chart derives 24 local-hour buckets for the current day from the same intervals. Recent focus periods can be compared with the immediately preceding period. Break intervals remain in history but are excluded from focus-time totals. A 10-second heartbeat lets startup recovery pause an interrupted run without counting the time Dayplan was not running. One device-wide active timer remains pinned to its originating workspace; the UI keeps it visible after switching workspaces and directs the user back to its owner.

The tray is created in the Electron main process. On macOS, a template icon displays the countdown next to it; on Windows, the countdown is available in the tray hover text and context menu. The countdown is recomputed from timestamps rather than decrementing a counter, which handles timer drift and sleep reliably. Native macOS notifications require a code-signed app; unsigned development builds may not deliver them.

### SQLite and secrets

The app opens `dayplan.sqlite3` below Electron's per-user `userData` path and applies ordered migrations. Global `settings` stores appearance and the opt-in MCP HTTP enabled flag. `workspaces` stores names and archive/setup state; `owner_profile` stores the local display name; `workspace_settings` stores each workspace's Todoist token and focus/break duration preferences. `task_templates` stores workspace-owned template definitions; migration v4 creates this table. Tokens are stored directly as UTF-8 bytes and are plain text at rest in the local database. Credential reads and writes stay in the main process, and the renderer receives configured status rather than the saved value. Migration v3 moves legacy token and focus preferences to the default workspace and preserves focus history and IDs. A fresh install enters onboarding; an upgrade opens its migrated workspace without forcing token re-entry.

### MCP

The existing MCP server runs with `--mcp` in a hidden Electron process and speaks stdio through the official TypeScript SDK. The optional HTTP server uses the SDK Streamable HTTP handler and Node adapter at `http://127.0.0.1:47631/mcp`. Settings persists its default-off enabled preference; the listener starts with the GUI when enabled and stops on disable or app exit. It binds only to loopback and uses the SDK Host and Origin validation guards. It has no authentication, so local processes may read task data.

Both transports register the same nineteen tools: one read-only workspace discovery tool, ten Todoist task/project/label/completed-history tools, and eight focus timer/statistics tools. Every task and focus tool requires a `workspace_id`; archived or unknown workspaces fail closed. Completed history accepts an inclusive `since` and exclusive `until` UTC timestamp range, bounded to three calendar months. Validated task writes and focus timer controls execute immediately. Only permanent task deletion uses a Dayplan confirmation, which explains that Todoist also deletes subtasks. A stdio helper shares the SQLite session repository; while the GUI is open, its main-process service observes those changes and updates the tray, renderer, and notifications. Inputs are schema-validated and bounded. HTTP startup failure, including an occupied port, leaves the GUI available and is shown in Settings. Stdio protocol output stays on stdout; diagnostics are sent to stderr.

### Settings

Settings provides System, Light, and Dark appearance choices stored globally, owner-name editing, and workspace rename/archive/restore. The selected workspace has its own Todoist token flow, including save, replace, remove, configured status, and connection test, plus its focus defaults. The persisted MCP HTTP toggle is global and controlled through narrow sender-validated preload/IPC methods; the renderer receives status but no generic server or IPC access. The renderer applies appearance immediately and follows operating-system changes while System is selected. First-run onboarding collects the owner name, first workspace name, optional Todoist connection, and workspace focus defaults; incomplete setup resumes from the first missing step.

## Data locations

Electron chooses a per-user application data directory through `app.getPath('userData')` on both platforms. The database file is `dayplan.sqlite3` within that directory. No `.env` file or plaintext credential file is used.

## Performance and reliability

- Network and SQLite operations stay outside React render functions.
- Countdown display updates are driven by one main-process timer service and do not keep a renderer interval alive while the window is hidden.
- The renderer remains sandboxed and the main event loop is not used for long synchronous work except bounded SQLite queries.
- Paginated Todoist requests detect repeated cursors and have request timeouts.
- Screens include loading, empty, and error states. Analytics charts show their source and refresh time.
- Analytics comparisons are limited to prior 7- or 30-day periods available inside the 90-day history window; a full 90-day view has no prior comparison period.
- Release readiness requires Electron ABI rebuilds, tests, and package verification on macOS and Windows.

## Release status

Windows packaging and release verification are still pending. See the [desktop implementation plan](DESKTOP_IMPLEMENTATION_PLAN.md) for current progress and remaining work.
