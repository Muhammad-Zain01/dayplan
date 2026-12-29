# Use Dayplan with an AI agent

Let Claude Code or another local AI agent manage your Dayplan tasks, goals and focus timer.

1. Open Dayplan and turn on **Settings → Local MCP server**.
2. Choose **Copy prompt**.
3. Paste it into your agent and write what you want after "My request:".

This is the text the button copies:

```text
Use my Dayplan app through its local MCP server to manage my tasks, goals and focus timer.

Setup (only if the "dayplan" tools are not available yet):
- The Dayplan app must be open, with Settings > Local MCP server turned on.
- In Claude Code, run: claude mcp add --transport http --scope user dayplan http://127.0.0.1:47631/mcp
- In another agent, add an HTTP MCP server with that same URL.
- Then ask me to restart the session so the tools load.

Rules:
1. Call workspace_list first and use the right workspace_id in every other call. If there is more than one workspace, ask me which one.
2. Look up real IDs before changing anything. Never guess IDs, projects or labels.
3. Changes happen immediately. If my request is unclear, ask first.
4. Only delete when I clearly ask. Deleting a Todoist task also deletes its subtasks, and Dayplan will ask me to confirm. Deleting a goal has no confirmation, so check with me first.
5. Priority numbers are reversed: 4 = P1 Urgent, 3 = P2 High, 2 = P3 Medium, 1 = P4 Normal.
6. Dates use YYYY-MM-DD, and weeks start on Monday.
7. Afterwards, tell me briefly what you changed.

What you can do:
- Tasks: list, create, update, complete, reopen, delete
- Goals: list, create, update, add progress, delete
- Focus: start, pause, resume or end a timer, start a break, see stats
- Calendar: see my focus history
- Reviews: see which ones are due

My request:
```

Other local apps on your computer can use the same address while the server is on. Turn it off when you don’t need it.
