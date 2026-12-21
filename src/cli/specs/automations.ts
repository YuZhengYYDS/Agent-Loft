import type { CommandSpec } from '../discovery/command-spec'
import { CLI_GLOBAL_FLAGS as GLOBAL_FLAGS } from '../../shared/cli/cli-argument-boundary'
import { TRIGGER_REPEATS_NOTE } from './automation-trigger-hints'

const AUTOMATION_TARGET_FLAGS = [
  'repo',
  'workspace',
  'project',
  'host',
  'project-host-setup',
  'source-context',
  'workspace-mode',
  'base-branch',
  'setup'
]
const AUTOMATION_SCHEDULE_FLAGS = ['trigger', 'schedule', 'time', 'day', 'timezone']
const AUTOMATION_PRECHECK_FLAGS = ['precheck', 'precheck-timeout']
const AUTOMATION_STATE_SWITCHES = ['enabled', 'disabled', 'reuse-session', 'fresh-session']
const AUTOMATION_STATE_FLAGS = [...AUTOMATION_STATE_SWITCHES, 'missed-run-grace-minutes']

export const AUTOMATION_COMMAND_SPECS: CommandSpec[] = [
  {
    path: ['automations', 'list'],
    summary: 'List scheduled Agent Loft automations',
    usage: 'agent-loft automations list [--json]',
    allowedFlags: [...GLOBAL_FLAGS],
    examples: ['agent-loft automations list', 'agent-loft automations list --json']
  },
  {
    path: ['automations', 'show'],
    summary: 'Show one Agent Loft automation',
    usage: 'agent-loft automations show <id> [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'id'],
    positionalArgs: ['id'],
    examples: [
      'agent-loft automations show 2f9e...',
      'agent-loft automations show --id 2f9e... --json'
    ]
  },
  {
    path: ['automations', 'create'],
    summary: 'Create a scheduled or event-driven Agent Loft automation',
    usage:
      'agent-loft automations create --name <name> (--trigger <preset|cron|rrule> | --on "<source>.<event> ..."... | --once --by <time> with --bot) --prompt <text> (--provider <agent> [--setup run|skip] [--repo <selector>|--workspace <selector>|--project <id-or-name> [--host <host>]|--project-host-setup <id>] | --bot <name> [--agent <agent> [--model <id>] [--effort <level>]] [--runs-in new|chat|chat:<id>] [--results-to chat|none] [--once [--by <time>]] [--item <n>]) [--precheck <command>] [--json]',
    allowedFlags: [
      ...GLOBAL_FLAGS,
      'item',
      'name',
      'prompt',
      'provider',
      'extra-agent-args',
      'bot',
      'agent',
      'model',
      'effort',
      'runs-in',
      'results-to',
      'on',
      'once',
      'by',
      ...AUTOMATION_PRECHECK_FLAGS,
      ...AUTOMATION_TARGET_FLAGS,
      ...AUTOMATION_SCHEDULE_FLAGS,
      ...AUTOMATION_STATE_FLAGS
    ],
    booleanFlags: ['once'],
    notes: [
      '--trigger accepts a preset: hourly, daily, weekdays or weekly (--time HH:MM, default 09:00; --day 0-6 for weekly, default 1 = Monday), e.g. --trigger daily --time 08:30. Or a 5-field cron expression, e.g. --trigger "*/10 * * * *" (every 10 minutes) or "0 9 * * 1-5" (weekdays at 9:00). Or an RRULE: FREQ=HOURLY with BYMINUTE (FREQ=HOURLY;BYMINUTE=15), FREQ=DAILY with BYHOUR and BYMINUTE (FREQ=DAILY;BYHOUR=9;BYMINUTE=0), or FREQ=WEEKLY with BYDAY, BYHOUR and BYMINUTE (FREQ=WEEKLY;BYDAY=MO,WE;BYHOUR=9;BYMINUTE=0), with no RRULE: prefix, DTSTART, UNTIL or COUNT. Times are the host\'s local time unless --timezone names a zone.',
      TRIGGER_REPEATS_NOTE,
      'When --repo is omitted, the CLI uses the enclosing Agent Loft worktree when one can be resolved from cwd.',
      'Use --project, or --project-host-setup, to run on a specific project host setup. --project takes the project id or the display name from `agent-loft project list`, and --host is only needed when the project is set up on more than one host.',
      '--host takes local, ssh:<target-id>, runtime:<environment-id>, or the bare host name `agent-loft host list` prints for any of them.',
      'Use --source-context with a JSON TaskSourceContext when task/provider data should come from a specific host/account; pass null on edit to clear it.',
      'Use --workspace to run in an existing worktree. With --repo or a project target, the automation creates a new worktree per run; with no target, a local create runs in the current Agent Loft worktree unless you pass --workspace-mode new-per-run.',
      'Use --setup run|skip for repository setup on new-per-run automations. Explicit choices override the repository setup policy and need a host running current Agent Loft. When omitted on create, no choice is saved; current Agent Loft skips setup.',
      'Use --precheck to run a command only before scheduled runs; exit code 0 continues, any other exit, error, or timeout skips the run.',
      'Use --precheck-timeout <seconds> to set the time limit (default 60 seconds). Skips appear in Agent Loft run history and agent-loft automations runs --id <automation-id> as skipped_precheck.',
      'Run now in Agent Loft and agent-loft automations run intentionally bypass the precheck so you can test or override the scheduled condition.',
      'Use --reuse-session only with existing-workspace automations to submit later runs to the previous live automation session when it is still available. Use --fresh-session to disable reuse.',
      "Use --bot <name> to run as a bot, in its folder with its agent; --provider and the project flags do not apply. --runs-in new (default) starts a new conversation each run, except that one made from a chat other than its Home Chat runs in that chat, so its results reach whoever asked there, and one made from a group room runs in that room as its owner's post (only the human owner, or that room seat's own bot from the room or its owner's chats, can create or edit one that runs in a group room); chat continues the bot's Chat; chat:<id> (from `agent-loft bot chats`) continues that chat, and a run fails if it was closed. Use --results-to chat (default) or --results-to none to keep the result in the run’s conversation. For the default destination, leave out --runs-in and --results-to. Both create and show print where the result goes as `results to:`.",
      'Use --on with --bot for events checked on this host. Repeat --on to match any of several events. Keep schedules and events in separate automations. Run `agent-loft automations trigger-options --bot <name>` for available events and filters.',
      "Use --agent <agent> [--model <id>] [--effort <level>] (bots only, with --runs-in new) to run a bot's automation on another agent or model than the bot's own; it keeps the bot's folder, memory and results. Use it instead of a project automation when a bot's job needs another model. Without --agent, --model and --effort apply to the bot's current agent.",
      'Use --item <n> (bots only) to link the automation to your item n, so the item shows what will wake you for it.',
      'Use --once with --bot to run on the first matching event and then remove the automation. By default this runs in the chat that created it, falling back to the bot’s Home Chat. Add --by <ISO time> to set a deadline (default 7 days). Use --once --by without --on for a one-time reminder.',
      'Use --extra-agent-args="--model opus --effort high" to add arguments after the host\'s default agent Arguments on each fresh run. Only model, effort, and a few safe options are accepted (Antigravity, Claude, Codex, CodeBuddy, Copilot, Cursor, Grok, OMP, Pi); extras cannot be combined with --reuse-session. On edit, --extra-agent-args= clears them.'
    ],
    examples: [
      'agent-loft automations create --name "Daily review" --trigger daily --prompt "Review open changes" --provider codex',
      'agent-loft automations create --name "Weekday triage" --trigger "0 9 * * 1-5" --prompt "Triage issues" --provider claude --repo my-repo',
      'agent-loft automations create --name "PR review" --trigger hourly --precheck "gh pr list --json number -q .[0].number" --prompt "Review requested PRs" --provider codex',
      'agent-loft automations create --name "Docs pass" --trigger daily --prompt "Tidy the docs" --provider claude --extra-agent-args="--model opus --effort high --add-dir docs"',
      'agent-loft automations create --name "Inbox" --bot ranger --on "gmail.new_email label=INBOX" --prompt "Summarize the new email" --results-to chat',
      'agent-loft automations create --name "Stretch break" --bot ranger --once --by <now plus 10 minutes, as YYYY-MM-DDTHH:MM:SS±HH:MM> --prompt "Remind me to stretch"',
      'agent-loft automations create --name "Stall investigator" --bot ranger --trigger "*/30 * * * *" --agent codex --model gpt-6.1-terra --effort high --results-to chat --prompt "Investigate stalls"',
      'agent-loft automations create --name "Meeting reminder" --bot ranger --on "calendar.starting_soon before=15" --prompt "Remind me about this meeting"'
    ],
    repeatableFlags: ['on']
  },
  {
    path: ['automations', 'watch-pr'],
    hidden: true,
    summary: 'Pull request event waits are unavailable in this build',
    usage:
      'agent-loft automations watch-pr <owner/repo#n> --bot <name> [--by <time> | --for <length>] [--prompt <text>] [--name <name>] [--agent <agent> [--model <id>] [--effort <level>]] [--runs-in new|chat|chat:<id>] [--results-to chat|none] [--json]',
    allowedFlags: [
      ...GLOBAL_FLAGS,
      'pr',
      'by',
      'for',
      'prompt',
      'name',
      'bot',
      'agent',
      'model',
      'effort',
      'runs-in',
      'results-to'
    ],
    positionalArgs: ['pr'],
    notes: ['Use `gh pr view` or `gh pr checks` to inspect a pull request directly.']
  },
  {
    path: ['automations', 'edit'],
    summary: 'Edit an Agent Loft automation',
    usage:
      'agent-loft automations edit <id> [--name <name>] [--trigger <preset|cron|rrule|none>] [--on "<source>.<event> ..."|none]... [--setup run|skip] [--agent <agent>|bot] [--model <id>] [--effort <level>] [--runs-in new|chat|chat:<id>] [--results-to chat|none] [--once [--by <time>]] [--json]',
    allowedFlags: [
      ...GLOBAL_FLAGS,
      'id',
      'name',
      'prompt',
      'provider',
      'extra-agent-args',
      'on',
      'agent',
      'model',
      'effort',
      'runs-in',
      'results-to',
      'once',
      'by',
      ...AUTOMATION_PRECHECK_FLAGS,
      ...AUTOMATION_TARGET_FLAGS,
      ...AUTOMATION_SCHEDULE_FLAGS,
      ...AUTOMATION_STATE_FLAGS
    ],
    booleanFlags: ['once', ...AUTOMATION_STATE_SWITCHES],
    positionalArgs: ['id'],
    repeatableFlags: ['on'],
    notes: [
      "--on replaces the bot automation's events; --on none removes them. --trigger none removes the schedule, leaving its events.",
      '--runs-in and --results-to change where a bot automation runs and where its results go, as on create; the automation keeps its id and run history.',
      "--agent, --model and --effort change a bot automation's own agent: --model or --effort alone keeps its agent and other choices; another --agent starts that agent on its defaults; --agent bot goes back to the bot's agent.",
      'Use --setup run|skip only for new-per-run automations. Omit it to preserve the saved setup choice.',
      'Omit --precheck to keep the saved precheck and its timeout; pass --precheck-timeout alone to retime the saved command, or --precheck "" to remove the precheck.',
      'Omit --base-branch to keep the saved base branch; pass --base-branch= or --base-branch "" to go back to the repository default base (--base-branch= is safer on Windows PowerShell 5.1).'
    ],
    examples: [
      'agent-loft automations edit 2f9e... --disabled',
      'agent-loft automations edit --id 2f9e... --trigger "30 * * * *" --json',
      'agent-loft automations edit 2f9e... --extra-agent-args=',
      'agent-loft automations edit 2f9e... --on "gmail.new_email label=INBOX" --on "calendar.starting_soon before=15"',
      'agent-loft automations edit 2f9e... --runs-in chat --results-to none',
      'agent-loft automations edit 2f9e... --runs-in chat:9b12... --results-to chat',
      'agent-loft automations edit 2f9e... --agent bot'
    ]
  },
  {
    path: ['automations', 'trigger-options'],
    summary: 'List the events a bot automation can start on',
    usage:
      'agent-loft automations trigger-options [--bot <name>] [--source gmail|calendar] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'source', 'bot'],
    notes: [
      'Use --bot to limit events to those enabled for that bot. Use --trigger on create for a schedule.'
    ],
    examples: [
      'agent-loft automations trigger-options --bot Ranger',
      'agent-loft automations trigger-options --source gmail'
    ]
  },
  {
    path: ['automations', 'remove'],
    aliases: [['automations', 'delete']],
    destructive: true,
    summary: 'Remove an Agent Loft automation and its run history',
    usage: 'agent-loft automations remove <id> [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'id'],
    positionalArgs: ['id'],
    examples: [
      'agent-loft automations remove 2f9e...',
      'agent-loft automations remove --id 2f9e... --json'
    ]
  },
  {
    path: ['automations', 'run'],
    summary: 'Run an Agent Loft automation now',
    usage: 'agent-loft automations run <id> [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'id'],
    positionalArgs: ['id'],
    notes: [
      'Use the full automation UUID from agent-loft automations list; shortened prefixes are not accepted.',
      'Like Run now in Agent Loft, this manually starts a run without executing the precheck; prechecks gate scheduled runs only.',
      'A queued or dispatching run has been accepted but may not have a workspace or terminal yet. Use agent-loft automations runs --id <automation-id> to follow its progress.'
    ],
    examples: [
      'agent-loft automations run 497bafa9-5a97-4f85-9e48-2b211b8f31fa',
      'agent-loft automations run --id 497bafa9-5a97-4f85-9e48-2b211b8f31fa --json'
    ]
  },
  {
    path: ['automations', 'cancel-run'],
    summary: 'Cancel an automation run Agent Loft still shows as running',
    usage: 'agent-loft automations cancel-run <automation-id> --run <run-id> [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'id', 'run'],
    positionalArgs: ['id'],
    notes: [
      'Marks a started (dispatched) run as failed so it no longer counts as running, for example one an Agent Loft restart left stuck. A run still starting is refused until it has started. It does not stop an agent that is still working; close its chat or terminal for that.',
      'A run that already finished is left as it is.'
    ],
    examples: ['agent-loft automations cancel-run 2f9e... --run 8c1d... --json']
  },
  {
    path: ['automations', 'runs'],
    summary: 'List automation run history',
    usage:
      'agent-loft automations runs [--id <automation-id>] [--limit <n>] [--cursor <cursor>] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'id', 'limit', 'cursor'],
    notes: [
      'Without --limit or --cursor, reads the whole history in pages, so a large history from a paired server still fits in its replies.',
      'With --limit or --cursor, prints one page (newest first, at most 100 runs) and its nextCursor; pass that as --cursor for the next page.'
    ],
    examples: [
      'agent-loft automations runs',
      'agent-loft automations runs --id 2f9e... --json',
      'agent-loft automations runs --limit 20 --json'
    ]
  }
]
