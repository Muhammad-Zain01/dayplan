# Desktop Implementation and Release Plan

## Current application state

Dayplan is a local-first Electron application with a React/TypeScript renderer and Todoist as the remote task source of truth. The local database lives under Electron `userData`. The current implementation includes:

- A single local owner profile and an unlimited number of local workspaces.
- Resumable first-run setup for owner name, workspace name, optional Todoist connection, and focus/break defaults.
- Workspace-scoped Todoist credentials, focus preferences, focus history, task views, and dashboard metrics. Reusing a Todoist token in two workspaces shows the same remote account in both.
- Workspace switching, creation, rename, archive, and restore. Archiving preserves local focus history and does not delete remote Todoist tasks.
- A v3 SQLite migration that moves existing credentials and focus preferences to a default workspace and preserves focus session and interval records.
- A single device-wide timer that remains attached to its originating workspace, even when the user changes workspaces.
- A focused Dashboard for today's counts and an activity grid of tasks and focus hours, plus a separate Analytics screen whose overview 7/30/90-day range drives truthful Todoist completion and persisted focus history charts, recent-period comparisons, completion weekday averages, and active-task priority/project breakdowns.
- Task lists with a visible, display-only sort (Todoist order, due date, priority, project, name) and grouped sections. Drag reordering for active Today tasks is available in Todoist order and is saved to Todoist.
- A renderer design system built from shadcn-style primitives: theme tokens for light and dark, a bundled Inter variable font, an in-app confirmation dialog in place of native `confirm`, and SVG charts with hover tooltips, keyboard focus, and a data-table view.
- Workspace-scoped task templates in SQLite, edited with individual task-title inputs, color-coded priority selectors, and add/remove controls in the in-app Tools catalog. Migration v5 upgrades older template tasks to P4 Normal. Every run asks for a due date, creates new Todoist Inbox tasks with that date and their saved priorities, and reports partial completion.
- Workspace activity labels, duration favorites, session repeats, task-linked focus and a daily target. The independent activity report charts up to 366 days and exports active intervals. Verify keyboard zoom, AM/PM, repeat, rename, source switching, collapsed navigation and task starts on both desktops.
- A Calendar with month, week, and day views of recorded focus time, weekly/monthly/yearly goals (Primary, Secondary, or Supporting; measured by number, percentage, stages, or a weighted checklist) with logged progress, and end-of-period reviews with an alert bar.
- An optional connection to the user's own Supabase project: two-way sync of goals and progress with a choice when both sides changed, a one-way backup of everything else, a difference check, and a read-only view of the backup.
- A button that copies a ready-made prompt for using Dayplan's local MCP server from an AI agent.
- A separate "Dayplan Test" identity for development runs and test packages, with its own data folder and MCP port.
- Sender-validated IPC and a narrow typed preload API. Task/focus MCP tools require an explicit workspace ID; only task deletion asks for Dayplan confirmation.

Task completion analytics are limited to the 90-day history loaded from Todoist. Active task breakdowns describe the current task snapshot and are not historical workload trends. Focus analytics cover up to 90 days of locally persisted intervals, scoped by workspace. Prior-period comparisons are shown only for 7- and 30-day windows within the available history.

## Required verification

Before a release, run the repository checks from the project root:

```sh
npm run typecheck
npm test
npm run build
```

The MCP HTTP tests bind to loopback and should be run in an environment that permits local network listeners. A restricted test sandbox may report `listen EPERM`; this is an environment limitation and does not replace a successful transport test in CI or on a developer machine.

Use temporary SQLite databases and fake Todoist responses for automated tests. Rehearse schema v3 through v11 against a disposable copy of an existing database before release and verify the original database remains untouched. Confirm owner setup, workspace switching, token separation, archive/restore, template workspace scoping and priorities, and focus history after migration.

## Platform release checklist

- Rebuild native dependencies for the Electron version used by the package.
- Build and launch the signed macOS app. Verify onboarding/migration, tray placement, close-to-tray, timer completion notification and sound, system sleep recovery, and app quit behavior.
- Build and launch the Windows installer. Verify tray placement, close-to-tray, timer completion notification and sound, system sleep recovery, and app quit behavior.
- On both systems, check the Calendar views, a live timer block, goals, a review, and the Home goal cards in light and dark mode at the minimum window size.
- Connect a dedicated test Supabase project. Check the first sync, a second sync that uploads nothing, a finished session arriving within seconds, a goal edited in the dashboard, a goal edited on both sides with each choice, a goal deleted in the dashboard, offline and back, a forced quit during a sync, a clean difference check, a repair, and the read-only view.
- On Windows, confirm the Supabase connection works with the bundled certificate and shows no certificate prompt.
- Test the opt-in local MCP HTTP endpoint and stdio helper with the official clients. Confirm workspace discovery, explicit workspace scoping, deletion-only confirmation, and credential-free outputs.
- Do not declare Windows release readiness until the packaged Windows build is verified.

Never commit or push changes unless the user asks.
