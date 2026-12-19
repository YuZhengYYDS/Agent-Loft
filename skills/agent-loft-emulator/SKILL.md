---
name: agent-loft-emulator
description: >-
  iOS Simulator control from inside Agent Loft, with the live device view in Agent Loft's
  emulator pane. Use when driving a booted Apple Simulator on macOS: taps,
  gestures, typing, hardware buttons, rotation, and the accessibility tree, or
  when an iOS change needs simulator evidence. For an Android device or emulator
  use the Android emulator skill; build and install the app with xcodebuild or
  simctl first.
license: Apache-2.0
---

# Agent Loft Emulator

This discovery stub loads the version-matched guide from the Agent Loft executable used for this session.

Prefer Agent Loft over raw `serve-sim` or direct `simctl` for simulator control inside Agent Loft; it
handles device scoping, helper lifecycle, and worktree context.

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
AGENT_LOFT skills get agent-loft-emulator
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
