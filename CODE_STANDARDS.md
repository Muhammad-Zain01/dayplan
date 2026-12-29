# Dayplan Code Standards

These rules apply to the Electron application, shared services, MCP server, tests, and automation.

## Architecture

- Use TypeScript with strict compiler settings. Keep Electron main, preload, renderer, and shared application code in separate modules.
- Keep React components focused on rendering and interaction. Put business logic in small classes: use cases, services, repositories, API clients, validators, and MCP tool handlers.
- Give every class one clear responsibility. Do not create a God class, global service locator, or module that mixes UI, persistence, networking, and policy.
- Depend on interfaces at external boundaries and inject concrete implementations during startup composition.
- Share application use cases between the UI and MCP tools; do not duplicate rules in a tool adapter or component.
- Keep modules cohesive, dependencies directed inward, and imports explicit. Avoid circular dependencies.
- Keep Electron privileged APIs in the main process or narrowly scoped preload bridge. The renderer must not access Node.js, SQLite, credentials, or arbitrary IPC channels directly.

## TypeScript and React

- Enable `strict`, `noUncheckedIndexedAccess`, and `exactOptionalPropertyTypes` where compatible; model nullable and optional values deliberately.
- Use descriptive domain names and explicit result/error types. Avoid `any`, unsafe casts, non-null assertions, and silent catch blocks.
- Validate all external inputs at runtime, including IPC messages, Todoist responses, persisted JSON, and MCP arguments.
- Use function components and hooks for React presentation. Keep React state local to presentation; move shared workflows and domain state into services or focused view models where needed.
- Keep components small. Extract repeated UI patterns into accessible components instead of passing large, unstructured prop objects.
- Use shadcn/ui components and Radix accessibility primitives consistently. Do not add a second component system for the same interaction.
- Do not add comments that restate the code. Write comments only to explain non-obvious constraints, security decisions, or compatibility work.

## Electron security and responsiveness

- Keep `contextIsolation`, renderer sandboxing, and restrictive Content Security Policy enabled; keep `nodeIntegration` disabled.
- Expose a small, typed API from preload. Validate the sender and payload for every IPC operation; never expose generic `send`, `invoke`, filesystem, shell, or database access.
- Keep network, database, filesystem, and credential operations out of React render paths. Run asynchronous work off the renderer's critical path and support cancellation when practical.
- Load only packaged local UI code. Deny unexpected navigation and new-window requests.
- Do not log task content, credentials, authorization headers, database values, or raw MCP arguments that may contain private data.

## Data, secrets, and Todoist

- Store app settings and local app-owned data in SQLite under the operating system's per-user application-data directory. Use parameterized SQL and ordered migrations.
- Store the Todoist token directly in the SQLite `workspace_settings` table as UTF-8 bytes, keyed by workspace, and leave it plain text at rest. Do not add a second credential store or encryption layer. Keep global appearance, MCP HTTP preference, and the Supabase connection string in `settings`.
- Store the Supabase connection string in the global `settings` table, also as plain text. Only `SupabaseConnectionService` reads or writes it. The renderer sees the host and database name, never the string, user name, or password.
- Keep the token inside the main-process credential service after saving. Do not log it, return the saved value to the renderer, or include it in MCP arguments, environment variables, or source control.
- Settings provides workspace-scoped Todoist token management, the Supabase backup connection, owner-name and workspace lifecycle controls, and a globally persisted System/Light/Dark appearance choice. Focus and break durations are stored with the workspace and edited in their owning module.
- Treat Todoist as the source of truth for tasks. Local task data, if cached, must be refreshable and must not imply an offline write succeeded remotely.
- Keep reusable task templates as workspace-scoped app-owned records in SQLite. Edit task titles in individual inputs with a priority selector, validate each saved task's content and Todoist API priority (1–4), and require an explicitly selected, validated due date for each run. Run them through the shared task service using the saved priorities and that date for every task, and report how many remote tasks were created if a run stops partway through. Migrate older title-only templates to P4 Normal without changing their identity or task order.
- Keep optional activity labels and Todoist references on focus sessions. Derive activity durations from clipped intervals, deduplicate session IDs when counting, and preserve unlabeled history. A label edit must respect workspace and backup boundaries.
- Persist focus sessions and their active intervals in SQLite. Use timestamp-derived elapsed time, exclude pauses and breaks from focus totals, and split interval totals across local calendar-day boundaries.
- Scope focus sessions, intervals, and focus metrics by workspace while maintaining one device-wide active timer pinned to its originating workspace.
- Keep desktop timer authority in the main process. Do not tie timer lifetime to a React component or visible window; handle window hiding, app quit, startup recovery, and system suspend explicitly.
- Treat workspaces as local organization boundaries, not Todoist tenancy: the same token in two workspaces exposes the same remote account in each. MCP task and focus tools require an explicit workspace ID.
- Keep HTTP construction, pagination, authentication, response parsing, and Todoist errors inside the Todoist integration module.
- Set `updated_at` with `nextUpdatedAt` on every change to a synced table, so a clock set backwards can't make a new edit look old. Timer heartbeats are not changes and must not touch it.
- Soft-delete rows in synced tables by setting `deleted_at` and `updated_at`, and exclude deleted rows from every read. A hard delete is a bug: the backup would never learn about it.
- Let the outbox triggers record changes. Do not write to `sync_outbox` from feature code; only the sync classes do. A new column or table that belongs in the backup needs a local migration, a remote migration, and an entry in `syncedTables.ts`.
- Never edit a released local or remote migration. Add the next version.
- Upload through `RemoteStore` only. An upload replaces a remote record only when the local `updated_at` is later. Read Supabase only through read-only transactions with a time limit, and validate every row before using it.
- Bring remote changes into SQLite only through `GoalSyncService`, and only for goals and progress. Compare contents with the last synced copy, not just `updated_at`. Write the merged rows in one transaction, and hold a conflicting goal out of the upload until the person chooses.
- Map every Supabase or network error to a fixed message in `RemoteError`. Drop the original error, because it can hold credentials or record contents.
- Build periods and calendar days from date parts with `period.ts` and `focusAggregation.ts`. Never add 24 hours to reach the next day.
- Compute totals and goal progress with the shared functions and query fragments for both local and Supabase data, so the two views can't disagree.
- Redact credentials and sensitive request details from all errors and diagnostics.

## MCP and AI-callable tools

- Implement MCP transport separately from module tools and shared application services.
- Give every tool a stable name, concise description, typed input/output schema, runtime validation, bounded behavior, and explicit risk classification.
- Use the same task use cases as the UI. Keep protocol metadata separate from business rules.
- Execute validated MCP writes directly, except Todoist task deletion, which requires Dayplan confirmation because Todoist also deletes subtasks.
- Keep MCP stdout limited to protocol output; send safe diagnostics to stderr.
- Keep HTTP MCP opt-in, loopback-only, and protected by Host and Origin validation. Do not add general-purpose renderer networking or IPC to control it. Document clearly that this endpoint has no authentication and that local processes can read task data; only task deletion uses Dayplan confirmation.
- Never expose credentials, unrestricted shell, arbitrary filesystem access, SQL execution, or unrestricted network requests as tools.
- Update `SKILL.md`, MCP documentation, and the tool catalog whenever an AI-callable feature changes.

## UI and performance

- Prefer clear hierarchy, restrained styling, consistent spacing, and useful empty, loading, offline, and error states.
- Keep the app responsive at compact and expanded desktop window sizes. Avoid gratuitous animation and large charting dependencies where simple summaries are clearer.
- Make interactive controls keyboard accessible and label them for assistive technology.
- Keep charts truthful: every metric needs a defined source and refresh time; do not invent historical data from a current snapshot.
- Keep focus statistics derived from persisted intervals, including zero-value days; do not infer history from the current timer state.

## Tests and verification

- Add focused tests for business behavior, validation, database migrations, Todoist requests, MCP schemas/authorization, and error paths.
- Use fake Todoist transports, temporary SQLite databases, and PGlite for Supabase SQL. Never use production credentials in tests.
- Put daylight-saving tests in `*.dst.test.ts` files; they run with a fixed time zone.
- Run formatting, lint, type checking, and tests after relevant changes. Verify packaged Electron behavior on macOS and Windows in CI.
- Do not claim a capability works until its implementation and relevant verification pass.
- Update `README.md`, `ARCHITECTURE.md`, and `AGENTS.md` when setup, platform support, data storage, security, or module boundaries change.
