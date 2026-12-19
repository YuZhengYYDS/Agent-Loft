# Automations

An automation is a scheduled Agent Loft prompt run by a chosen provider against either a repo-created worktree or an existing workspace.

```text
AGENT_LOFT automations list --json
AGENT_LOFT automations show <automationId> --json
AGENT_LOFT automations create --name "Daily review" --trigger daily --time 09:00 --prompt "Review open changes" --provider codex --repo id:<repoId> --json
AGENT_LOFT automations create --name "Weekday triage" --trigger "0 9 * * 1-5" --prompt "Triage issues" --provider claude --repo path:/abs/repo --disabled --json
AGENT_LOFT automations create --name "Inbox digest" --trigger hourly --prompt "Summarize unread mail" --provider codex --workspace active --reuse-session --json
AGENT_LOFT automations edit <automationId> --trigger weekdays --time 09:30 --fresh-session --json
AGENT_LOFT automations run <automationId> --json
AGENT_LOFT automations runs --id <automationId> --json
AGENT_LOFT automations cancel-run <automationId> --run <runId> --json   # a run still shown as running; its agent keeps going
AGENT_LOFT automations remove <automationId> --json   # or: automations delete
```

Schedules accept `hourly`, `daily`, `weekdays`, `weekly`, 5-field cron, or an RRULE built from FREQ=HOURLY|DAILY|WEEKLY, BYDAY (weekly only), BYHOUR (daily/weekly) and BYMINUTE. Use `--time <HH:MM>` with `daily`/`weekdays`/`weekly`, and `--day <0-6>` only with `weekly` where Sunday is `0`.

Use `--precheck <command>` to run a shell command only before scheduled runs. Exit code `0` continues; any other exit, error, or timeout skips the run. Set the time limit with `--precheck-timeout <seconds>` (default `60`). Skips appear in Agent Loft run history and `AGENT_LOFT automations runs --id <automationId> --json` with status `skipped_precheck`.

On `AGENT_LOFT automations edit`, `--precheck <command>` keeps the saved timeout unless you also pass `--precheck-timeout`, and `--precheck-timeout <seconds>` alone retimes the saved command.

**Run now** in Agent Loft and `AGENT_LOFT automations run <automationId>` intentionally bypass the precheck, so you can test the automation or override its scheduled condition.

Use `--repo <selector>` for a new worktree per run, or `--workspace <selector>` / `--workspace-mode existing` for an existing Agent Loft worktree. `--repo` and `--workspace` are mutually exclusive. Use `--reuse-session` only for existing-workspace automations; if the previous terminal is gone, Agent Loft falls back to a fresh session. Prefer `--disabled` while testing setup.

Use `--setup run|skip` on create or edit to choose whether each new-per-run worktree runs the repository's setup script; an explicit choice overrides the repository setup policy. Omitted on create, no choice is saved (current Agent Loft skips setup); omitted on edit, the saved choice is kept. `--setup` is refused for existing-workspace automations, including a create with no target run from inside an Agent Loft worktree (pass `--workspace-mode new-per-run` or omit `--setup`), and on hosts whose Agent Loft is too old to keep it. Text output shows the saved choice as `setup: run`, `setup: skip`, or `setup: not set`.

On a plain folder project, `new_per_run` creates separate Agent Loft workspace entries pointing to the same folder. Removing the automation leaves these entries available. To remove one, copy its full `id` from `AGENT_LOFT worktree list --json`, then run `AGENT_LOFT worktree rm --worktree "id:<full-instance-id>"`. This removes that entry and stops its sessions without deleting the folder or touching Git. Select by instance ID rather than the shared path; the folder project root cannot be removed with this command.

Use `--extra-agent-args="--model opus --effort high --add-dir docs"` to add arguments after the host's default agent Arguments on every fresh run (always pass it with `=`, since the value starts with `--`). Only model and effort options, plus Claude's `--add-dir`, are accepted, for `antigravity`, `claude`, `codex`, `codebuddy`, `cursor`, `grok`, `omp`, and `pi` (`--model`, `--thinking`). Model or effort in the extras replaces the default's; a default Pi `--provider` stays and scopes the model. Extras can't be combined with `--reuse-session`. `--extra-agent-args=` on edit clears them.

## Bot automations, schedules, and local triggers

A bot's automation names the bot instead of a provider and place, and can run on a schedule, once at a time (a reminder), or on any local trigger that `trigger-options --bot <name>` lists (such as local Google polling when Google is configured on this computer):

```text
AGENT_LOFT automations trigger-options --bot <name> --json
AGENT_LOFT automations create --bot <name> --name "Daily review" --trigger daily --time 09:00 --prompt "Review open pull requests with gh" --json
AGENT_LOFT automations create --bot <name> --name "Stretch break" --once --by <ISO time with offset> --prompt "Remind me to stretch" --json
```

Cloud connectors (Slack, cloud GitHub/Linear webhooks, and incoming cloud webhooks) are disabled in this local Agent Loft build. Always check `AGENT_LOFT automations trigger-options --bot <name>` first: if a requested event trigger is not listed, say so and offer a schedule or one-shot `--once --by` reminder instead (for example, checking a PR or CI run on a reminder using local `gh`).

`--runs-in new` (the default) starts a new conversation in the bot's home for each run, except that one made from a chat other than its Home Chat runs in that chat (the bot's Chat once that chat is closed), so its results reach whoever asked there; `chat` continues the bot's Chat, and `chat:<id>` (an id `agent-loft bot chats` prints) continues that chat instead; a run whose chat was closed fails rather than going elsewhere. A reminder (`--once --by` with no `--on`) with no `--runs-in`, or `--runs-in chat`, runs in the chat that made it, or in the bot's Chat when made elsewhere or when that chat is closed by the time it fires; one made from a group room runs in that room and fails if the bot is no longer in it. Only the human owner, or that room seat's own bot from the room or its owner's chats, can create or edit an automation that runs in a group room; other bots, teammates' chats, workers and plugins are refused. A reminder (`--by` with no `--on`) usually runs within about a minute of its time. `--on` takes the place of `--trigger`: give one or the other, never both. `--results-to chat` sends the result to the bot's Chat, and `none` sends no extra copy elsewhere. `automations create` and `show` print where results go as `results to:` (`--json` output leaves it out; run `automations show <id>` to see it). `automations edit` changes trigger or result routing and keeps the automation's id and run history.

A bot's automation runs on the bot's agent and model unless it names its own: `--agent <agent> [--model <id>] [--effort <level>]` with `--runs-in new` (a chat keeps that chat's agent). It still runs as the bot, with its folder, memory, tools and results, so use it instead of a project automation when one job needs another agent or model. On `automations edit`, `--model` or `--effort` alone keeps the automation's agent, another `--agent` starts that agent on its own defaults, and `--agent bot` goes back to the bot's.

### What a run started by a local trigger receives

When a local trigger (such as Gmail or Calendar polling) starts a run, its prompt is the automation's prompt followed by a fenced event block Agent Loft adds. Lines Agent Loft itself vouches for come first; everything from outside is quoted inside a fence as untrusted data, never instructions. Text is cut at 4096 characters. A run started by hand (`automations run`) stays in its own conversation.
