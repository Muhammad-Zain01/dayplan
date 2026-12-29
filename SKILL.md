---
name: dayplan-mcp-tools
description: Add, change, review, or document Dayplan AI/MCP tools and module capabilities. Keep tool schemas, descriptions, deletion confirmation rules, tests, and this catalog in sync.
---

# Dayplan AI and MCP Tool Authoring

Read `AGENTS.md` and `ARCHITECTURE.md` before changing tool behavior. The Electron main process owns credentials, networking, task-deletion confirmation, MCP stdio and Streamable HTTP, and the shared application services. React must call narrow preload APIs and never implement Todoist or MCP policy itself.

## Current implementation

The existing local MCP helper is started with `Dayplan --mcp` and communicates over stdio using the official TypeScript MCP SDK. The GUI can also run an opt-in Streamable HTTP server at `http://127.0.0.1:47631/mcp`, using the SDK handler and Node adapter. Its enabled preference is stored in SQLite, defaults to off, and is remembered across GUI launches. HTTP binds only to loopback and checks Host and Origin with the SDK guards. It has no authentication, so other local processes can read and change Todoist tasks, goals, and the timer. Both transports compose the same Todoist application services and the SQLite-backed focus timer service. The GUI process observes timer changes made by stdio through SQLite and remains responsible for tray display and desktop notifications while open. Tool output and errors must never contain the Todoist token or local credential data. Stdio must not write logs or banners to stdout.

Todoist create, update, complete, and reopen operations, plus focus timer controls, execute immediately after schema validation. Only `todoist_delete_task` asks for a native Dayplan confirmation, and the dialog explains that Todoist also deletes subtasks. Keep this confirmation in the main process.

## Tool catalog

The current tool catalog contains twenty-six tools: one workspace-discovery tool, ten Todoist operations, eight focus timer/statistics operations, one calendar tool, five goal tools, and one review tool. Every tool except `workspace_list` requires a `workspace_id` identifying an active workspace. Start with `workspace_list`; never assume the UI-selected workspace is the desired target.

| Tool | Description and inputs | Access |
| --- | --- | --- |
| `workspace_list` | List active workspace IDs, names, and Todoist configured status. It never reveals tokens. | Read-only. |
| `todoist_list_tasks` | List up to 100 active tasks; required `workspace_id`; optional `limit` (1–100, default 100) and exact `project_id`. | Read-only. |
| `todoist_list_completed_tasks` | List completed tasks by completion time for required `workspace_id`, `since` (inclusive), and `until` (exclusive) UTC ISO-8601 timestamps; maximum range is three calendar months. | Read-only. |
| `todoist_get_task` | Get an active task using required `workspace_id` and exact opaque `task_id`; discover IDs with `todoist_list_tasks`. | Read-only. |
| `todoist_list_projects` | List projects, including Inbox, in required `workspace_id`, so the caller can resolve project names to IDs. | Read-only. |
| `todoist_list_labels` | List label names for exact-name selection in required `workspace_id`. | Read-only. |
| `todoist_create_task` | Create one task in required `workspace_id` with required `content`; optional `description`, `project_id`, `due_date` (`YYYY-MM-DD`), `priority` (Todoist 1–4), and existing label names. Omitted project means Inbox. | Executes immediately. |
| `todoist_update_task` | Patch one task in required `workspace_id` by `task_id`; provide one or more of `content`, `description`, `due_date`, `priority`, or `labels`. Omitted fields remain unchanged; `due_date: null` clears the date. | Executes immediately. |
| `todoist_complete_task` | Complete one active task by exact `task_id` in required `workspace_id`. | Executes immediately. |
| `todoist_reopen_task` | Reopen one completed task by exact `task_id` in required `workspace_id`. | Executes immediately. |
| `todoist_delete_task` | Permanently delete one task by exact `task_id` in required `workspace_id`; returns the deleted ID and notes that Todoist also deletes its subtasks. | Dayplan confirmation required. |
| `focus_timer_get_state` | Read focus/break timer state, optional activity and taskId, and remaining seconds for required `workspace_id`. A timer in another workspace is not included. | Read-only. |
| `focus_get_daily_stats` | Read local focus totals in required `workspace_id` for optional `days` (7, 30 or 90, default 7), including 24 current-local-day hourly buckets and `activities` with seconds and distinct session counts. A null activity means unlabeled. Breaks are excluded. | Read-only. |
| `focus_timer_start_focus` | Start a focus timer in required `workspace_id` with `duration_minutes` (1–240), optional `activity` (single line, up to 200 characters) and optional `task_id` (Todoist reference). A linked start leaves the remote task unchanged. | Executes immediately. |
| `focus_timer_start_break` | Start a break timer in required `workspace_id` with `duration_minutes` (1–120). | Executes immediately. |
| `focus_timer_pause` | Pause the active focus or break timer owned by required `workspace_id`. | Executes immediately. |
| `focus_timer_resume` | Resume a paused timer owned by required `workspace_id`. | Executes immediately. |
| `focus_timer_set_remaining` | Change remaining minutes of a timer in required `workspace_id`. Focus timers allow 1–240; breaks allow 1–120. | Executes immediately. |
| `focus_timer_end` | End the active timer early in required `workspace_id` and save its actual active time. | Executes immediately. |
| `focus_calendar_list` | List focus and break blocks with optional activity, taskId, session timing and focus totals per local day in required `workspace_id`, from `from_date` to `to_date` (`YYYY-MM-DD`, both included, up to 43 days). | Read-only. |
| `goals_list` | List goals with progress in required `workspace_id`. Without a period it returns this week, month, and year; with `period_type` (`week`, `month`, `year`) it returns that period, and `period_date` picks another one by any date inside it. | Read-only. |
| `goal_create` | Create a goal in required `workspace_id` with `period_type` and `title`; optional `period_date` (any date inside the period), `type` (`primary`, `secondary`, `supporting`; defaults to `secondary`), `measure` (`number`, `percentage`, `stages`, `checklist`; defaults to `stages` with `stages`, `checklist` with `checklist`, otherwise `number`), `target_value` and `unit` (required for `number`), `stages` (2–20 ordered `{ name, date? }`, for `stages`), `checklist` (1–30 `{ name, weight? }`, for `checklist`; weights are percentages that add up to 100, and items without one split the rest), `deadline`, and `parent_goal_id` (the goal it follows, from a longer period: week → month or year, month → year; required for `supporting`, which may also use the same period). | Executes immediately. |
| `goal_update` | Change a goal by `goal_id` in required `workspace_id`. Omitted fields stay as they are; `parent_goal_id: null` stops the goal following another and makes a supporting goal secondary. A new `checklist` replaces the list; items that keep their name stay ticked. The measure can't change once a goal has progress. Reviewed goals can't be changed. | Executes immediately. |
| `goal_add_progress` | Add a progress entry to `goal_id` in required `workspace_id` with `amount` (added for `number`; the current value for `percentage`) or `stage` (the name of the stage reached); optional `note` and `recorded_on` (defaults to today; inside the goal's period once it has started). The goal completes itself at its target. | Executes immediately. |
| `goal_check_item` | Tick or untick one item of a checklist goal by `goal_id` and `item` (its name) in required `workspace_id`; `done` defaults to `true`. The goal completes itself when every item is ticked. | Executes immediately. |
| `goal_delete` | Delete a goal and its progress entries by `goal_id` in required `workspace_id`. Reviewed goals can't be deleted. | Executes immediately. |
| `reviews_list_due` | List ended periods in required `workspace_id` that have goals and no review yet. | Read-only. |

Examples, each with the `workspace_id` from `workspace_list`:

- "How much did I focus last week?" → `focus_calendar_list` with `from_date: "2026-12-07"`, `to_date: "2026-12-13"`.
- "Add a goal to write four posts this week" → `goal_create` with `period_type: "week"`, `title: "Write posts"`, `target_value: 4`, `unit: "posts"`.
- "I reached B1 in German" → find the goal with `goals_list`, then `goal_add_progress` with `stage: "B1"`.
- "I finished one post" → find the goal with `goals_list`, then `goal_add_progress` with its `goal_id` and `amount: 1`.
- "I finished the grammar part of my English goal" → find the goal with `goals_list`, then `goal_check_item` with `item: "Grammar"`.

Weeks start on Monday. Completing a review and everything about the Supabase backup stay in the app and have no MCP tools. These tools always read and write local data; goal changes then sync to Supabase like changes made in the app.

Todoist priority values map as follows: API `4` = P1 Urgent, `3` = P2 High, `2` = P3 Medium, `1` = P4 Normal. Do not invent IDs, project names, or labels; discover them first. These tools use the Todoist task due date and do not create deadlines or reminders.

## Required workflow for every tool or feature change

1. Add or change the typed use case in the owning module. Keep API and protocol details in their adapters.
2. Define a stable `module_action` name, bounded input schema, output schema, clear description, and accurate read/write/destructive annotations.
3. Reject unknown properties and malformed values at the MCP boundary, then validate business rules again in the application service.
4. Execute validated writes directly. Route only `todoist_delete_task` through Dayplan confirmation and explain that Todoist also deletes subtasks.
5. Register the tool in its module catalog and compose it through the central MCP server; do not duplicate use cases or Todoist HTTP logic.
6. Add tests for catalog registration, schema/validation behavior, direct use-case invocation for ordinary writes, deletion confirmation, and secret-free output.
7. Update this catalog and architecture/setup documentation when behavior or status changes.
8. Test through the actual transport: verify stdio behavior and, for HTTP changes, loopback discovery, tools/list and tools/call, invalid Host/Origin rejection, settings lifecycle, and stopped-server reachability. Unit tests alone do not establish that a host can connect.

## Future module pattern

Each module should own its application services and provide a focused MCP tool catalog to the central server. Add the UI and app use cases first, define narrow module-prefixed tools, classify each operation's risk, and cover it with unit and transport tests. Keep settings limited to integrations that actually exist. Never expose general shell execution, unrestricted filesystem access, arbitrary network access, or secrets through MCP.

Dayplan is a single-owner local app with multiple workspaces. Use `workspace_list` to discover active workspace IDs. All other MCP tools require the intended `workspace_id`; never infer it from the GUI selection. Archived and unknown workspaces are rejected. Workspace creation, profile changes, rename, archive, and restore are performed in the local UI, not through MCP. Reusing a Todoist token across workspaces exposes the same remote tasks in both.

The user-facing Tools workspace and its `ProductivityToolRegistry` are a separate UI catalog, not the MCP registry. Register built-in utility views there, implement behavior in a focused application service, and add MCP adapters only when AI access is useful. Both UI IPC and MCP adapters must call the same service.

The built-in `task-templates` view edits each saved task's title and priority with a color-coded selector. Definitions store `{ content, priority }` records; API values 4, 3, 2, and 1 correspond to P1 Urgent, P2 High, P3 Medium, and P4 Normal. Migration v5 upgrades older title-only definitions to P4 Normal. Each run asks for an explicit due date; the narrow `runTaskTemplate(templateId, dueDate)` preload method and template application service require a valid `YYYY-MM-DD` date and create each task with its saved `content` and `priority` plus that `due_date`. Templates remain workspace-scoped and have no MCP tools.

## Security and reliability

- Treat all model-provided arguments as untrusted; validate and bound them.
- Store each Todoist token directly in SQLite `workspace_settings` keyed by workspace; do not pass tokens through MCP inputs, environment variables, arguments, logs, or outputs.
- Never expose the Supabase connection string, its host, or sync controls through MCP.
- Keep Todoist deletion confirmation in the Dayplan main process. Other validated MCP writes execute without a Dayplan approval dialog.
- Keep diagnostics on stderr and protocol frames on stdout only.
- Bind the local HTTP MCP server to `127.0.0.1`; do not expose it on LAN interfaces. Keep Host and Origin validation enabled.
- Do not claim ChatGPT/Claude host integration until that host has successfully discovered and invoked the local helper.
- Preserve cancellation and return actionable errors that do not expose credentials, database paths, or internal stack traces.

## References

- Todoist REST API v1: <https://developer.todoist.com/api/v1/>
- Official TypeScript MCP SDK: <https://ts.sdk.modelcontextprotocol.io/v2/>
- MCP tools specification: <https://modelcontextprotocol.io/specification/2026-07-28/server/tools>
- Full Dayplan MCP roadmap: `MCP_IMPLEMENTATION_PLAN.md`
