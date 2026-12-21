import { describe, expect, it } from 'vitest'
import { BOT_AGENTS } from '../../shared/bot-types'
import { workflowWaitRecipe } from '../../shared/automation-workflow-wait-recipe'
import {
  formatBotItemReportHint,
  slackThreadPostCommand
} from '../../shared/bots/bot-item-report-hint'
import { botGoogleRefusal } from './bot-google-access'
import { lookAroundPrompt } from './bot-look-around-prompt'
import {
  BOT_APPEND_FIRST_RUN_RULES,
  BOT_FIRST_RUN_RULES,
  botRulesBlock,
  buildBotPreamble
} from './bot-preamble'

const FORBIDDEN_PATTERNS: ReadonlyArray<readonly [string, RegExp]> = [
  ['Agent Loft brand word', /\bOrca\b/],
  [
    'primary orca CLI command',
    /\borca (?:bot|linear|slack|automations|orchestration|skills|repo|worktree|terminal|webhooks|artifacts|plugin)\b/
  ],
  ['legacy onorca.dev URL', /onorca\.dev/i],
  ['legacy github.com/stablyai/orca URL', /github\.com\/stablyai\/orca/i],
  ['PropelAuth cloud auth', /PropelAuth/i],
  ['Loft/Agent Loft Cloud', /\b(?:Orca|Agent Loft) Cloud\b/i],
  ['disabled plugin catalog CLI', /\bplugin catalog\b/i],
  ['disabled plugin update CLI', /\bplugin update\b/i],
  ['disabled artifacts share CLI', /\bartifacts share\b/i],
  ['disabled skills share CLI', /\bskills share\b/i],
  ['disabled bot connectors CLI', /\bbot connectors\b/i],
  [
    'disabled slack CLI',
    /\b(?:AGENT_LOFT|agent-loft|orca) slack\s+(?:find|read|post|react|edit|delete|check|attach)\b/
  ],
  ['disabled webhooks CLI', /\b(?:AGENT_LOFT|agent-loft|orca) webhooks\b/],
  ['disabled automations watch-pr CLI', /\bwatch-pr\b/],
  ['disabled slack-cards reference', /\bslack-cards\b/],
  ['removed bot reply --file/--note/--react flags', /\bbot reply\b[^\n]*--(?:file|note|react)\b/],
  ['removed bot reply --note syntax', /--note\s+path:line:text/],
  ['removed bot reply --react syntax', /--react\s+:emoji:/]
]

function assertCleanPrompt(label: string, text: string): void {
  expect(text.length, label).toBeGreaterThan(0)
  for (const [reason, pattern] of FORBIDDEN_PATTERNS) {
    expect(text, `${label} must not contain ${reason}`).not.toMatch(pattern)
  }
}

describe('Agent Loft 25-agent bot prompts and runtime hints', () => {
  it('audits all 25 BOT_AGENTS preambles, first-run rules, look-around, origin hints, Google refusal, and workflow recipe', () => {
    expect(BOT_AGENTS).toHaveLength(25)

    for (const agent of BOT_AGENTS) {
      const preamble = buildBotPreamble({
        name: 'AuditBot',
        agent,
        soul: null,
        memory: null
      })
      expect(preamble, `preamble(${agent})`).toContain('a bot that runs in Agent Loft')
      expect(preamble, `preamble(${agent})`).toContain('bot reply --text')
      expect(preamble, `preamble(${agent})`).toContain('--text-file')
      assertCleanPrompt(`buildBotPreamble(${agent})`, preamble)
    }

    assertCleanPrompt('BOT_FIRST_RUN_RULES', BOT_FIRST_RUN_RULES)
    assertCleanPrompt('BOT_APPEND_FIRST_RUN_RULES', BOT_APPEND_FIRST_RUN_RULES)
    assertCleanPrompt(
      'lookAroundPrompt',
      lookAroundPrompt({ focus: '', history: { open: [], started: [], dismissed: [] } })
    )
    assertCleanPrompt('botGoogleRefusal', botGoogleRefusal({ name: 'Scout', google: false }) ?? '')
    assertCleanPrompt(
      'formatBotItemReportHint(historical Slack)',
      formatBotItemReportHint({
        number: 42,
        title: 'Fix login',
        status: 'working',
        doneMeans: 'Merged',
        startedIn:
          'https://acme.slack.com/archives/C123456/p1712000000000100?thread_ts=1712000000.000100'
      })
    )
    assertCleanPrompt('workflowWaitRecipe', workflowWaitRecipe('agent-loft'))

    expect(
      slackThreadPostCommand(
        'https://acme.slack.com/archives/C123456/p1712000000000100?thread_ts=1712000000.000100',
        'agent-loft'
      )
    ).toBeNull()
  })
})

it('emits the exact launcher and current CLI guide in built-in rules', () => {
  const cli =
    process.platform === 'win32' ? 'agent-loft' : '"${AGENT_LOFT_CLI_COMMAND:-agent-loft}"'
  for (const agent of BOT_AGENTS) {
    const rules = botRulesBlock(agent)
    expect(rules).toContain(cli + ' skills get agent-loft-cli --reference bots')
    expect(rules).not.toContain('ORCA_CLI_COMMAND')
    expect(rules).not.toContain('AGENT_"${')
  }
})
