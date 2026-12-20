---
name: orchestration
description: >-
  Run work in separate Agent Loft worker agents and get their results back. Use when
  the user invokes /orchestration, asks for Agent Loft workers or supervision
  (monitor, task DAGs, ask/reply, decision gates), or asks to split,
  parallelize or fan out code changes across agents, worktrees or branches;
  use Agent Loft workers for those. Also use when the work needs a different agent
  (such as Codex from Claude) or its own Agent Loft workspace: "Have Codex (or
  Claude) review this and report back" means an Agent Loft worker of that agent.
  Also use when you are a dispatched worker (a prompt with Task and Dispatch
  IDs: ask, worker_done). Unless the user asks for Agent Loft workers or a named
  agent, searches, reads and research in your workspace stay with your own
  subagents, even in parallel. Use `agent-loft-cli` to hand work off
  with nothing expected back ("hand off", "handover", "give this to another
  agent", "another worktree"), and for terminal control, shell commands,
  worktree management, and reading or waiting on terminals.
---

# Agent Loft Orchestration

This discovery stub loads the version-matched guide from the Agent Loft executable used for this session.

Never substitute a non-Agent Loft subagent tool when the user asked for Agent Loft orchestration.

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
AGENT_LOFT skills get orchestration
```

That prints the compact, version-matched guide for the exact binary that will handle your
next commands. It covers the normal local coordinator loop and dispatched-worker
obligations. For a conditional action gate such as remote placement, uncertain release
recovery, or expanded DAG work, load only the reference that gate names with
`AGENT_LOFT skills get orchestration --reference references/<file>.md`
(`--references` lists the names). If that binary rejects `--reference`, run
`AGENT_LOFT skills get orchestration --full` and read the named bundled reference before acting.

Use the selected executable's `--help` for commands or flags the guide does not cover. A
`runtime_unavailable` error is usually transient while Agent Loft is busy or restarting: wait a few
seconds and retry the command. Before retrying a command that changes something, check whether
it already took effect, and reuse any request ID the error names. `AGENT_LOFT open` can bring Agent Loft's
window to the front over the user's work, so never run it to retry a failed command. Run it only
when the user asks, or when Agent Loft is really not running: `AGENT_LOFT status --json` reports
`result.app.running: false` and no `result.app.restarting`, or every command, `AGENT_LOFT status` included, still cannot connect
after about 30 seconds of retries. If a command fails with `runtime_access_denied`, your
sandbox blocked the connection: re-run it with escalated permissions, and do not run
`AGENT_LOFT open` or restart Agent Loft. If `skills get` is unknown,
explain that updating Agent Loft restores the guide; use `--help` for read-only discovery and do not
guess unsupported commands.
