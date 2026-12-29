<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/branding/dayplan-logo-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset="assets/branding/dayplan-logo-light.svg">
    <img src="assets/branding/dayplan-logo-light.svg" alt="Dayplan" width="320">
  </picture>
</h1>

<p align="center">A calm, local-first desktop workspace for planning tasks and protecting your focus.</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-348E7C?style=flat-square" alt="MIT License"></a>
  <img src="https://img.shields.io/badge/version-0.3.0-5C6B68?style=flat-square" alt="Version 0.3.0">
  <img src="https://img.shields.io/badge/Electron-44.3.0-47848F?logo=electron&logoColor=white&style=flat-square" alt="Electron 44.3.0">
  <img src="https://img.shields.io/badge/React-19.2-149ECA?logo=react&logoColor=white&style=flat-square" alt="React 19.2">
  <img src="https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white&style=flat-square" alt="TypeScript 5.9">
  <img src="https://img.shields.io/badge/Vite-7-646CFF?logo=vite&logoColor=white&style=flat-square" alt="Vite 7">
</p>

<p align="center">
  <a href="#preview">Preview</a> ·
  <a href="#features">Features</a> ·
  <a href="#run-locally">Run locally</a> ·
  <a href="#connect-an-mcp-client">MCP API</a> ·
  <a href="#back-up-to-supabase">Supabase backup</a> ·
  <a href="#local-data-and-privacy">Privacy</a>
</p>

Dayplan is a macOS and Windows desktop app for keeping Todoist work, local focus sessions, and multiple personal workspaces in one quiet, dependable place. Your data stays on your device while Todoist remains the source of truth for remote tasks.

## Preview

<p align="center">
  <img src="dayplan-preview.png" alt="Dayplan dashboard preview" width="960">
</p>

## Features

### Plan your work

- **Dashboard** — See today's task counts, an activity grid of finished tasks or focus hours for the month or the last year, your goals, and a quick focus control.
- **Analytics** — Explore up to 90 days of Todoist completion history and local focus time, plus weekday, priority, and project breakdowns.
- **Today and Tasks** — Search, filter, create, edit, complete, reopen, and delete tasks. Lists can be sorted by Todoist order, due date, priority, project, or name, with matching group headers; sorting is display-only and never changes Todoist. With Todoist order selected, active Today tasks can be reordered by dragging and the change is saved to Todoist.
- **Task details** — Set a due date and priority, with description and labels under More details.
- **Task templates** — Save a named list of task titles in Tools using individual inputs with add/remove controls and a color-coded priority selector for each task: P1 Urgent (red), P2 High (orange), P3 Medium (blue), and P4 Normal (gray). Choose a due date each time you run a template; all new Todoist Inbox tasks use that date and their saved priorities. Existing templates upgrade to P4 Normal. Templates are local to the selected workspace.

### Protect your focus

- **Focus timer** — Run 1–240-minute focus intervals or 1–120-minute breaks with pause, resume, and time adjustment controls.
- **Activities** — Start with a description, reuse a recent label, or leave it blank. The timer icon on a task starts a linked focus session. Type to filter the labels, or use × to remove one from the list. Set favorites, saved labels, a daily target and startup behavior under Focus → Defaults. Continuing creates a separate session. Editing a label leaves Todoist unchanged.
- **Activity reports** — See time by activity, day, and hour as charts, for up to 366 days, and export the active intervals as CSV. This works without Todoist. The optional rename-all action applies to every exact match in this workspace, even outside the visible dates.
- **Focus insights** — Review hourly focus across the day and up to 90 days of daily history derived from persisted active intervals; pauses and breaks are excluded.
- **Desktop alerts** — Receive a notification and audible alert when focus or break timers finish. Start 5, 15, 30, or 60 minutes of focus from the menu bar or system tray.

### See your time and reach your goals

- **Calendar** — See focus hours per day in month, week, and day views, with active intervals as blocks and gaps for pauses. Select a block to edit its activity or start it again. In Day, use `+`, `-`, `0`, or Fit day. The time-format toggle switches between AM/PM and 24-hour display. A running timer grows live. Use `D`, `W`, `M`, `T`, and the arrow keys to move around.
- **Goals** — Set weekly, monthly, and yearly goals as Primary (must be completed), Secondary, or Supporting another goal. Measure each by a number, a percentage, stages such as A1 to C2, or a checklist whose weighted items you tick in any order, with a deadline. A weekly goal can follow a monthly one, and a monthly goal a yearly one. Log progress and the goal completes itself at the target.
- **Reviews** — When a week, month, or year ends, Dayplan reminds you to check off its goals and carry over or drop what isn't done. Primary goals can only be finished or carried over. Past results stay in the history.

### Workspaces that stay yours

- **Multiple workspaces** — Keep independent Todoist tokens, focus settings, and focus history in each workspace. Rename, archive, and restore spaces without deleting remote tasks.
- **Guided onboarding** — Set your owner name, workspace, Todoist connection, and timer defaults on first launch or when creating a new workspace.
- **Local-first storage** — Store the owner profile, workspace selection, settings, focus history, goals, reviews, and task templates in SQLite on your device.
- **Optional Supabase sync** — Goals sync both ways with your own Supabase project, and everything else is backed up there. Check that both sides match, and browse the backup read-only. See [Back up to Supabase](#back-up-to-supabase).

### Local automation

- **MCP tools** — Use twenty-six workspace-scoped tools for Todoist tasks, completed-task history, projects, labels, focus controls, statistics, calendar, goals, and due reviews over stdio or opt-in local HTTP.
- **Safe boundaries** — Validated task writes and timer controls run immediately; permanent task deletion asks for confirmation because Todoist also deletes subtasks.

The MCP tool `focus_timer_start_focus` accepts optional `activity` and `task_id`. Timer snapshots and `focus_calendar_list` return those values as `activity` and `taskId` when present. `focus_get_daily_stats` includes seconds and distinct session counts by activity over 7, 30 or 90 days. These tools use local data and require `workspace_id`.

Focus duration defaults to 30 minutes and break duration to five minutes. See the [architecture notes](ARCHITECTURE.md#focus-timer) for behavior and data boundaries.

## Requirements

- Node.js 24 or later and npm.
- macOS or Windows for local desktop execution. Native modules must be installed/rebuilt on the target operating system.

macOS native notifications require a code-signed app; unsigned builds may not display them. Tray controls and timer state remain available.

## Run locally

```sh
npm install
npm run dev
```

This starts **Dayplan Test**, which keeps its data in a separate `DayPlan Test` folder. It can run next to an installed Dayplan and never touches its data.

Run checks:

```sh
npm run typecheck
npm test
npm run build
```

Package on the current OS:

```sh
npm run build
npx electron-builder --mac dmg
npx electron-builder --win nsis
```

To try a packaged build without replacing your installed Dayplan, build the test version. It goes to `release-test/` and has its own name, data folder, and MCP port (`47632`):

```sh
npm run package:test:mac
npm run package:test:win
```

`npm install` builds the SQLite module for Electron. If `npm test` reports a `NODE_MODULE_VERSION` mismatch, run `npm rebuild better-sqlite3` before testing and `npm run rebuild:app` before starting the app again. The package scripts force this rebuild themselves.

To run the sync tests against a real Postgres server instead of the built-in one, set `DAYPLAN_TEST_POSTGRES_URL` to a disposable server whose user can create databases and roles.

The package for each operating system is built on that OS. GitHub Actions builds and uploads both installers on pushes to `main`, pull requests, and manual workflow runs. Download the workflow artifacts and attach them to a GitHub Release manually when you are ready to publish a version.

## Connect an MCP client

Dayplan exposes a simple local Streamable HTTP MCP API that works with Codex and any other compatible client. It also supports stdio for clients that launch a local process:

```json
{
  "mcpServers": {
    "dayplan": {
      "command": "/path/to/Dayplan",
      "args": ["--mcp"]
    }
  }
}
```

On macOS, the executable is inside `Dayplan.app/Contents/MacOS/Dayplan`. On Windows, use the installed `Dayplan.exe`.

To use the HTTP API, open Dayplan Settings and enable **Local MCP server**, then point your client at:

```text
http://127.0.0.1:47631/mcp
```

For example, Codex can use this configuration:

```toml
[mcp_servers.dayplan]
url = "http://127.0.0.1:47631/mcp"
```

Keep Dayplan open while a client uses the server. The endpoint starts automatically whenever the setting is enabled and stops when the app quits. It listens only on `127.0.0.1`; Host and Origin headers are checked. There is no authentication, so other local applications can read and change Todoist tasks, goals, and the timer. Only deleting a task requires Dayplan confirmation. Call `workspace_list` to discover active workspace IDs, then include the chosen `workspace_id` in every other tool call. If port `47631` is occupied, Settings reports the problem; close the process using that port, then turn the server off and on again. The endpoint is local to the computer running Dayplan.

## Back up to Supabase

This is optional. Goals and their progress sync both ways. Everything else is a one-way backup, and your computer stays the main copy.

1. Create a project at [supabase.com](https://supabase.com) and save its database password.
2. In the project, choose **Connect** and copy the **Session pooler** string (port 5432). The Transaction pooler (port 6543) isn't supported.
3. Replace `[YOUR-PASSWORD]` with the database password. If it has characters such as `@`, `#`, or `/`, percent-encode them.
4. In Dayplan, open **Settings › Backup and sync**, paste the string, and choose **Save and connect**.

Dayplan creates its tables in a private `dayplan` schema and uploads everything. After that it uploads changes a few seconds after you make them. Offline changes wait and sync when you're back online.

### Goals sync both ways

You can edit the `goals` and `goal_progress_entries` tables in the Supabase dashboard. Dayplan brings those changes in when you open Goals or return to its window, when the app starts, when the connection returns, every 5 minutes, and on **Sync now**.

- If a goal changed in both places, Dayplan shows the differences and asks: **Keep mine** or **Use Supabase**. Until you choose, both sides stay as they are.
- Progress added in both places is kept, without asking.
- To delete a goal in Supabase, set its `deleted_at` or delete the row. If every goal disappears at once, Dayplan treats it as an emptied backup and uploads them again.
- Reviewed goals are read-only. A change to one in Supabase is put back.
- After one computer upgrades the Supabase tables, computers on an older Dayplan can't sync until they're updated.

### Everything else

- **Uploaded:** workspace names, focus sessions including activity labels and linked Todoist task IDs, goals and progress, reviews, and task templates.
- **Never uploaded:** Todoist tokens and tasks, the connection string, your owner name, timer defaults, and app settings.
- **Check differences** compares both sides and can upload anything Supabase is missing. Except for goals, records that are newer in Supabase are reported and left alone.
- The **Local / Supabase** switch in Calendar, Analytics, and Task templates shows the backup read-only.
- **Disconnect** stops the backup and keeps the data in both places.

The tables have row-level security with no policies and no rights for Supabase's public API roles. Don't add `dayplan` to the exposed schemas in the Data API settings.

If you'd rather not use the `postgres` user, run this in the Supabase SQL editor **before** connecting, then use `dayplan_sync.<project-ref>` as the user name in the connection string:

```sql
CREATE ROLE dayplan_sync LOGIN PASSWORD 'choose-a-long-password';
GRANT dayplan_sync TO postgres;
CREATE SCHEMA dayplan AUTHORIZATION dayplan_sync;
```

## Local data and privacy

Dayplan creates `dayplan.sqlite3` under Electron's per-user `userData` directory. Todoist tokens and focus-duration preferences are stored per workspace in SQLite's `workspace_settings` table; tokens are plain text at rest and remain main-process-only. Global appearance, the MCP server preference, and the Supabase connection string stay in the `settings` table; the connection string is also plain text at rest and main-process-only. The owner profile, selected workspace, focus sessions, intervals, goals, reviews, and workspace-scoped task templates are also stored locally. Nothing leaves your computer except requests to Todoist and, if you connect it, syncing with your own Supabase project. A template run creates fresh Todoist tasks; if a run stops partway through, tasks already created remain in Todoist and Dayplan reports the count. The saved token is never returned to the renderer. Workspaces are local organizational boundaries: connecting the same Todoist account in multiple workspaces exposes that account's same remote tasks in each one.

The app does not read or persist an environment-variable dump and does not require a `.env` file for runtime credentials.

## Project documents

- [Architecture](ARCHITECTURE.md)
- [Code standards](CODE_STANDARDS.md)
- [Desktop implementation plan](DESKTOP_IMPLEMENTATION_PLAN.md)
- [Calendar, goals, and Supabase plan](CALENDAR_GOALS_SYNC_PLAN.md)
- [MCP implementation plan](MCP_IMPLEMENTATION_PLAN.md)
- [Workspace and onboarding plan](WORKSPACE_IMPLEMENTATION_PLAN.md)
- [Use Dayplan with an AI agent](AI_AGENT_GUIDE.md)
- [AI/MCP tool authoring skill](SKILL.md)
- [Agent instructions](AGENTS.md)
