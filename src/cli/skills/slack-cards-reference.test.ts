import { afterEach, describe, expect, it, vi } from 'vitest'
import type { HandlerContext } from '../dispatch/dispatch'
import { main } from '../index'
import { BUNDLED_SKILL_GUIDES } from './bundled-skill-guides'
import type { BundledSkillGuide } from './bundled-skill-guide-table'
import * as guideTable from './bundled-skill-guide-table'
import { SKILL_GUIDE_GET_HANDLER } from './skill-guide-get'
import { referenceHostCapability } from './skill-guide-host-gate'

const SLACK_SCHEMA = '# Slack cards (reference schema)\n\n```json\n{"blocks":[]}\n```\n'

async function capture(run: () => Promise<unknown>): Promise<string> {
  const stdout = vi.spyOn(process.stdout, 'write').mockReturnValue(true)
  try {
    await run()
    return stdout.mock.calls.map(([chunk]) => String(chunk)).join('')
  } finally {
    stdout.mockRestore()
  }
}

function context(flags: [string, string | boolean][]): HandlerContext {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: skills get reads only flags, json, and client.call.
  return {
    flags: new Map(flags),
    json: false,
    client: { isRemote: false, call: vi.fn(async () => ({ result: { settings: {} } })) }
  } as unknown as HandlerContext
}

/** A CLI skill under either name, with its references in whatever folder the generator used. */
function cliGuide(name: string): BundledSkillGuide {
  return {
    name,
    description: 'CLI',
    markdown: `---\nname: ${name}\n---\n\n# CLI\n`,
    aliases: [],
    references: [
      { name: 'browser', markdown: '# Browser\n' },
      { name: 'slack-cards', markdown: SLACK_SCHEMA }
    ]
  }
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('disabled Slack connector reference', () => {
  it('is gated by reference name', () => {
    expect(referenceHostCapability('slack-cards')).toBe('slack-connector')
    expect(referenceHostCapability('browser')).toBeNull()
    expect(referenceHostCapability('toString')).toBeNull()
  })

  it('is still bundled, so only the gate keeps it from agents', () => {
    const owners = BUNDLED_SKILL_GUIDES.filter((guide) =>
      guide.references.some((reference) => reference.name === 'slack-cards')
    )
    expect(owners.length).toBeGreaterThan(0)
  })

  it('refuses skills get --reference slack-cards on the bundled CLI skill', async () => {
    const owner = BUNDLED_SKILL_GUIDES.find((guide) =>
      guide.references.some((reference) => reference.name === 'slack-cards')
    )!
    for (const selector of ['slack-cards', 'references/slack-cards.md']) {
      await expect(
        capture(() =>
          SKILL_GUIDE_GET_HANDLER['skills get']!(
            context([
              ['topic', owner.name],
              ['reference', selector]
            ])
          )
        )
      ).rejects.toThrow(
        `Reference "${selector}" for ${owner.name} is unavailable: the Agent Loft feature it covers is turned off on this host.`
      )
    }
    const exitCode = process.exitCode
    try {
      const listed = await capture(() => main(['skills', 'get', owner.name, '--references']))
      expect(listed.trim().split('\n')).not.toContain('slack-cards')
      const full = await capture(() => main(['skills', 'get', owner.name, '--full']))
      expect(full).not.toContain('slack-cards')
      expect(full).not.toContain('Slack cards (reference schema)')
    } finally {
      process.exitCode = exitCode
    }
  })

  it.each(['orca-cli', 'agent-loft-cli'])('is withheld from the %s skill', async (name) => {
    vi.spyOn(guideTable, 'loadCanonicalGuides').mockResolvedValue([cliGuide(name)])
    await expect(
      capture(() =>
        SKILL_GUIDE_GET_HANDLER['skills get']!(
          context([
            ['topic', name],
            ['reference', 'slack-cards']
          ])
        )
      )
    ).rejects.toThrow(/is unavailable: the Agent Loft feature it covers is turned off on this host/)
    const listed = await capture(() =>
      SKILL_GUIDE_GET_HANDLER['skills get']!(
        context([
          ['topic', name],
          ['references', true]
        ])
      )
    )
    expect(listed.trim().split('\n')).toEqual(['browser'])
    const full = await capture(() =>
      SKILL_GUIDE_GET_HANDLER['skills get']!(
        context([
          ['topic', name],
          ['full', true]
        ])
      )
    )
    expect(full).toContain('references/browser.md')
    expect(full).not.toContain('slack-cards')
    expect(full).not.toContain(SLACK_SCHEMA.trim())
  })
})
