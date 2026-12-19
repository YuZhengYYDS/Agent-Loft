---
name: agent-loft-cli
description: >-
  Operate Agent Loft-managed worktrees, folder contexts, terminals, repos, automations, worktree
  comments, and Agent Loft's embedded browser through the `agent-loft` CLI. Use when the user says
  "$agent-loft-cli", "Agent Loft worktree", "child worktree", "spawn codex/claude in a worktree",
  "read/wait/send Agent Loft terminal", "handoff" / "handover" / "give this to another agent",
  "ask/tell/message another agent" (including an agent on a paired Agent Loft server), or
  "Agent Loft browser". Also use for opening, testing, screenshotting, or checking how a local or
  external web page renders while working in Agent Loft, unless the user or project names another
  browser tool; plain HTTP or API calls (curl, fetch) do not need it. Prefer it over raw git
  worktree, ad hoc PTYs, or Computer Use when Agent Loft state is involved. Use Computer Use only
  when a visible window needs GUI control that a CLI, filesystem, or API cannot do.
---

# Agent Loft CLI

This discovery stub loads the version-matched guide from the Agent Loft executable used for this session.

## Resolve the CLI for this session

Choose the executable once and reuse it for every later command:

- If the `AGENT_LOFT_CLI_COMMAND` environment variable is set, use its value. Agent Loft exports it
  in sessions it starts when it knows their executable, such as WSL terminals and agent
  chats.
- Otherwise, in a dev checkout whose session exposes `AGENT_LOFT_DEV_REPO_ROOT`, use `orca-dev`.
- Otherwise, on Linux outside an Agent Loft-managed terminal, use `orca-ide`. Never run bare
  `orca` there — outside Agent Loft's terminals it normally resolves to the
  GNOME Orca screen reader (`/usr/bin/orca`) and starts speech on the user's machine.
- Otherwise, use `agent-loft` if it is available on `PATH` (for example `command -v agent-loft`
  in POSIX shells, `Get-Command agent-loft -ErrorAction SilentlyContinue` in PowerShell, or
  `where agent-loft` in cmd.exe). Only on SSH remotes and Windows, where the CLI may still be
  installed under its former name, fall back to `orca` if `agent-loft` is not found. macOS has
  no `orca` command: if `agent-loft` is missing there, report it and stop.

Below, `AGENT_LOFT` is a placeholder for the executable you resolved. Substitute it before
running anything; do not create a shell variable or run `AGENT_LOFT` literally. This works the
same way in POSIX shells, PowerShell, and cmd.exe.

If the selected executable cannot run, report its exact error and stop. Do not fall through
to another executable, which could silently target a different Agent Loft build. Exception: on
Windows, when `AGENT_LOFT_CLI_COMMAND` or `AGENT_LOFT_TERMINAL_HANDLE` is set (Agent Loft supplied the
executable), a sandboxed shell that reports it as not recognized or access denied before
Agent Loft itself runs cannot read Agent Loft's install. Re-run that command, and later Agent Loft commands,
with escalated permissions before giving up.

## Load the version-matched guide before running Agent Loft commands

```text
AGENT_LOFT skills get agent-loft-cli
```

Run `skills get` as shown, without `--json`: `--json` packs the guide into one escaped line.
If your tool cuts the middle out of the guide, read only the missing line range rather than
loading the whole guide again. Prefer `--json` for other commands. Use the selected
executable's `--help` for commands or flags the guide does not cover. A
`runtime_unavailable` error is usually transient while Agent Loft is busy or restarting: wait a
few seconds and retry the command. Before retrying a command that changes something, check
whether it already took effect, and reuse any request ID the error names. `AGENT_LOFT open` can
bring Agent Loft's window to the front over the user's work, so never run it to retry a failed
command. Run it only when the user asks, or when Agent Loft is really not running:
`AGENT_LOFT status --json` reports `result.app.running: false` and no `result.app.restarting`, or every command, `AGENT_LOFT status`
included, still cannot connect after about 30 seconds of retries. If a command fails with
`runtime_access_denied`, your sandbox blocked the connection: re-run it with escalated
permissions, and do not run `AGENT_LOFT open` or restart Agent Loft. If `skills get` is unknown, explain
that updating Agent Loft restores the guide; use `--help` for read-only discovery and do not guess
unsupported commands.
