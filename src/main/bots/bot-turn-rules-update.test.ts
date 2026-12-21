import { createHash } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
import {
  BOT_HOST_IDENTITY_LINE,
  botLaunchedTurnRules,
  botRulesKey,
  withBotRulesUpdate
} from './bot-turn-rules-update'
import { botRulesBlock, buildBotPreamble } from './bot-preamble'

const RULES = { block: '## Tools\n\n- one\n\n## Rules\n\n- one', name: 'Scout' }

/** A chat that started under the old build: its context holds a key this build no longer sends. */
const oldChat = () =>
  botLaunchedTurnRules({
    ...RULES,
    delivered: false,
    rebuilt: false,
    recorded: 'key-from-loft-build'
  })

describe('bot rules update host identity', () => {
  it('tells a chat from the old build that it runs in Agent Loft and that Agent Loft was its old name', () => {
    const plan = withBotRulesUpdate(oldChat(), undefined, null, vi.fn())
    const lines = plan?.text.split('\n') ?? []
    expect(lines[0]).toMatch(
      /^\[Agent Loft rules update: where you run, your name and the Tools and Rules/
    )
    expect(lines[2]).toBe(BOT_HOST_IDENTITY_LINE)
    expect(lines[3]).toBe('Your name is Scout. If SOUL.md names you differently, use Scout.')
    expect(BOT_HOST_IDENTITY_LINE).toContain('runs in Agent Loft')
    expect(BOT_HOST_IDENTITY_LINE).toMatch(
      /earlier mention of Orca means this app under its former name/
    )
    expect(plan?.text.endsWith(RULES.block)).toBe(true)
  })

  it('keeps the identity to one short line', () => {
    expect(BOT_HOST_IDENTITY_LINE).not.toContain('\n')
    expect(BOT_HOST_IDENTITY_LINE.length).toBeLessThan(120)
  })

  it('reaches a chat that holds rules from before this line existed, once', () => {
    const keep = vi.fn()
    const plan = withBotRulesUpdate(oldChat(), undefined, null, keep)
    expect(plan?.instructionsKey).toBe(botRulesKey(RULES))
    plan?.given({ instructionsRecorded: true })
    const kept = keep.mock.calls.at(-1)?.[0]
    expect(kept.held).toBe(botRulesKey(RULES))
    expect(withBotRulesUpdate(kept, undefined, null, vi.fn())).toBeNull()
  })

  it('sends nothing more to a fresh chat whose launch prompt already says Agent Loft', () => {
    const fresh = botLaunchedTurnRules({
      ...RULES,
      delivered: true,
      rebuilt: false,
      recorded: botRulesKey(RULES)
    })
    expect(withBotRulesUpdate(fresh, undefined, null, vi.fn())).toBeNull()
    const preamble = buildBotPreamble({ name: 'Scout', agent: 'claude', soul: null, memory: null })
    expect(preamble.split('\n')[0]).toBe(
      'You are Scout, a bot that runs in Agent Loft. Your home is the current folder.'
    )
  })
})

describe('bot rules update across builds', () => {
  // The receipt a previous build stored, written out: scheme v2 over the text it sent, nothing else.
  const previousBuildReceipt = (block: string, name: string) =>
    createHash('sha256')
      .update(
        `v2\nYou are a bot that runs in Agent Loft. Any earlier mention of Orca means this app under its former name.\nYour name is ${name}. If SOUL.md names you differently, use ${name}.\n\n${block}`
      )
      .digest('hex')

  it('sends nothing to a resumed chat after a rebuild that left the rules unchanged', () => {
    const resumed = botLaunchedTurnRules({
      block: botRulesBlock('claude'),
      name: 'Scout',
      delivered: false,
      rebuilt: false,
      recorded: previousBuildReceipt(botRulesBlock('claude'), 'Scout')
    })
    expect(withBotRulesUpdate(resumed, undefined, null, vi.fn())).toBeNull()
  })

  it('sends the block when its text changed', () => {
    const resumed = botLaunchedTurnRules({
      block: `${botRulesBlock('claude')}\n- a new rule`,
      name: 'Scout',
      delivered: false,
      rebuilt: false,
      recorded: previousBuildReceipt(botRulesBlock('claude'), 'Scout')
    })
    expect(withBotRulesUpdate(resumed, undefined, null, vi.fn())?.text).toContain('- a new rule')
  })
})
