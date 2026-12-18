# Dayplan Agent Instructions

Read [CODE_STANDARDS.md](CODE_STANDARDS.md) before changing application code. These repository-level requirements apply to all contributors.

## Product and platform

- Dayplan is an Electron desktop productivity app targeting macOS and Windows.
- Build the renderer with React, TypeScript, Vite, and the shadcn/ui component approach.
- Settings supports the Todoist API token, the Supabase backup connection, and a persisted System/Light/Dark appearance choice. Do not add controls for future or unimplemented integrations.
- Todoist remains the source of truth for remote tasks. SQLite holds local settings and app-owned data; any task cache must remain refreshable.
- Store reusable task templates per workspace in SQLite with a title and validated Todoist priority per task, and create their remote tasks through the shared task application service. Upgrade older title-only templates to P4 Normal while preserving their IDs and task order.
- Calendar shows local focus history by day, week, and month. Weeks start on Monday; breaks are shown but never counted as focus time.
- Goals belong to one week, month, or year in a workspace and have a target number, unit, priority, deadline, and manually logged progress. A goal completes itself when its progress reaches the target. Reviewed goals are read-only.
- An ended period that has goals raises a review alert. Completing a review stays in the app and is not an MCP tool.
- SQLite is the main database. Supabase is an optional one-way backup: Dayplan uploads, never downloads into local data, and never replaces a newer remote record. Supabase data can be viewed read-only. Do not add two-way sync without an approved plan.
- The Focus module owns timer state and history in SQLite. Its main-process timer continues when the window is hidden, stops on explicit quit, and pauses on system sleep.
- Unpackaged runs and the `package:test:*` builds are "Dayplan Test", with their own data folder (`DayPlan Test`) and MCP port (47632). Only the production package uses the real `DayPlan` folder. Keep `src/main/app/AppIdentity.ts` failing safe to the test identity.
- Verify Windows packaging before declaring the app ready for cross-platform release.

## Architecture

- Keep main process, preload bridge, renderer, shared domain, integrations, persistence, and MCP transport in separate modules.
- Use small classes for core services, repositories, use cases, APIs, coordinators, and MCP registries. Avoid God classes and duplicated rules.
- React function components are for presentation. They call narrow typed preload methods; they do not contain application business rules.
- UI IPC and MCP tools must call the same application service methods.
- Keep the in-app Tools catalog separate from the MCP protocol registry; built-in tool views use stable registry IDs, and their business logic lives in focused main-process services exposed through narrow preload methods.
- Validate all external input at runtime, including IPC payloads, API responses, and MCP tool arguments.
- Keep main-process authority narrow and validate each IPC sender. Never expose a generic IPC, filesystem, shell, database, or arbitrary network API to the renderer.

## Storage and credentials

- Keep the SQLite file under Electron's per-user `app.getPath('userData')` directory. Create ordered, repeatable migrations and parameterized queries.
- Store focus sessions and each active interval in SQLite. Exclude paused intervals and breaks from focus totals, and group interval overlap by local calendar day.
- Store each Todoist token directly in the SQLite `workspace_settings` table as plain text at rest, keyed by workspace. Keep global appearance, MCP HTTP state, and the Supabase connection string in `settings`. Do not add a second credential store or encryption layer.
- The Supabase connection string is the only other stored credential. It is plain text at rest, read and written only by `SupabaseConnectionService` in the main process, and travels from the renderer once, when it is saved. Never put it in IPC responses, MCP, logs, or errors. Always verify the server's TLS certificate.
- Synced tables (workspaces, task templates, focus sessions and intervals, goals, progress entries, reviews, review items) need a UUID, `updated_at` through `nextUpdatedAt`, and soft deletes. Never hard-delete their rows. Database triggers queue their changes for upload.
- Keep one local owner profile shared by multiple independent workspaces. Store workspace metadata in `workspaces`; scope Todoist credentials, focus preferences, focus history, and statistics by workspace. The same Todoist token in multiple workspaces points to the same remote tasks.
- Fresh installs run resumable owner/workspace onboarding; upgrades migrate existing token and focus data to the default workspace without forcing token re-entry.
- Do not store a raw environment-variable dump or introduce `.env` files for runtime credentials. User-entered secrets are the Todoist token and the Supabase connection string in Settings.
- Do not return a saved token or connection string to the renderer or put credentials in MCP arguments, environment variables, logs, errors, or source control.

## MCP

- Use the official TypeScript MCP SDK and keep stdio output protocol-only.
- Reuse task application services from the UI. Every task, focus, calendar, goal, and review tool requires a validated `workspace_id`; sync has no MCP tools; add read-only workspace discovery, but keep workspace lifecycle out of MCP. Validated task writes and timer actions run immediately.
- Deletion confirmation must explain that Todoist also deletes subtasks. MCP annotations accurately describe destructive operations.
- Update `SKILL.md`, MCP documentation, and architecture/tool inventory whenever a callable feature or tool changes.

## Verification and documentation

- Run `npm run typecheck`, `npm test`, and `npm run build` after meaningful changes.
- Test persistence with temporary databases, integration clients with fake fetch responses, Supabase SQL with PGlite, and MCP tools without production credentials. Never point tests at a real Supabase project.
- Rebuild native dependencies for Electron and verify packaged builds on both macOS and Windows using CI.
- Verify tray placement, close-to-tray behavior, notifications, and timer recovery in packaged macOS and Windows builds.
- Keep source formatted and dead code removed. Avoid comments that merely repeat the code.
- Update `README.md`, `ARCHITECTURE.md`, `CODE_STANDARDS.md`, and `DESKTOP_IMPLEMENTATION_PLAN.md` when platform setup, boundaries, security, or storage behavior changes.
- Never commit or push unless the user asks.
