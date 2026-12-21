import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { createGlobalSettingsFixture } from '../../shared/settings/global-settings-test-fixture'
import { BUNDLED_SKILL_SOURCES } from '../../main/skills/bundled-skill-install/bundled-skill-sources'
import type { HandlerContext } from '../dispatch/dispatch'
import { main } from '../index'
import { BUNDLED_SKILL_GUIDES } from './bundled-skill-guides'
import { loadCanonicalGuides, requireTopic } from './bundled-skill-guide-table'
import { SKILL_GUIDE_GET_HANDLER } from './skill-guide-get'
import { readEnabledHostCapabilities } from './skill-guide-host-gate'

const REPO_ROOT = resolve(__dirname, '../../..')

const FORBIDDEN_CLOUD_OR_STALE_PATTERNS: ReadonlyArray<readonly [string, RegExp]> = [
  ['legacy onorca.dev URL', /onorca\.dev/i],
  ['legacy github.com/stablyai/orca URL', /github\.com\/stablyai\/orca/i],
  ['PropelAuth cloud auth', /PropelAuth/i],
  ['Agent Loft Cloud / Agent Loft Cloud', /\b(?:Orca|Agent Loft) Cloud\b/i],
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
  ['disabled cloud relay flag', /--relay\b/],
  ['removed bot reply --file/--note/--react flags', /\bbot reply\b[^\n]*--(?:file|note|react)\b/],
  ['removed bot reply --note syntax', /--note\s+path:line:text/],
  ['removed bot reply --react syntax', /--react\s+:emoji:/]
]

const DISABLED_REFERENCES_BY_TOPIC: Readonly<Record<string, ReadonlySet<string>>> = {
  'agent-loft-cli': new Set(['artifacts', 'skill-sharing', 'slack-cards'])
}

function assertCleanLocalText(label: string, content: string): void {
  for (const [reason, pattern] of FORBIDDEN_CLOUD_OR_STALE_PATTERNS) {
    expect(content, `${label} must not contain ${reason}`).not.toMatch(pattern)
  }
}

async function runSkillsCli(args: string[]): Promise<string> {
  const stdout = vi.spyOn(process.stdout, 'write').mockReturnValue(true)
  const exitCode = process.exitCode
  try {
    await main(args)
    expect(process.exitCode ?? 0).toBe(0)
    return stdout.mock.calls.map(([chunk]) => String(chunk)).join('')
  } finally {
    stdout.mockRestore()
    process.exitCode = exitCode
  }
}

function makeMockSkillGetContext(
  flags: Map<string, string | boolean>,
  settings: Record<string, unknown>
): HandlerContext {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: skills get reads only flags, json, and client.call/isRemote.
  return {
    flags,
    json: false,
    client: {
      isRemote: false,
      call: vi.fn(async () => ({ result: { settings } }))
    }
  } as unknown as HandlerContext
}

async function runSkillGetHandlerWithSettings(
  flags: Map<string, string | boolean>,
  settings: Record<string, unknown>
): Promise<string> {
  const stdout = vi.spyOn(process.stdout, 'write').mockReturnValue(true)
  try {
    await SKILL_GUIDE_GET_HANDLER['skills get']!(makeMockSkillGetContext(flags, settings))
    return stdout.mock.calls.map(([chunk]) => String(chunk)).join('')
  } finally {
    stdout.mockRestore()
  }
}

describe('Agent Loft bundled skill guides, host gate, and digests', () => {
  it('serves Agent Loft branded guides via skills list and skills get while preserving canonical skill IDs', async () => {
    const listOutput = await runSkillsCli(['skills', 'list', '--json'])
    const parsed = JSON.parse(listOutput) as {
      topics: Array<{ name: string; description: string }>
    }
    const topicNames = parsed.topics.map((topic) => topic.name)
    expect(topicNames).toEqual(BUNDLED_SKILL_GUIDES.map((guide) => guide.name))
    expect(topicNames).toContain('agent-loft-cli')
    expect(topicNames).toContain('orchestration')

    for (const topic of parsed.topics) {
      expect(topic.description).not.toMatch(/\bOrca\b/)
      const output = await runSkillsCli(['skills', 'get', topic.name])
      expect(output).toContain(`name: ${topic.name}`)
      expect(output).toContain('Agent Loft')
      expect(output).not.toMatch(/\bORCA\b/)
      expect(output).not.toMatch(/\bOrca\b(?!WorkerApi|FrameApi|Events|Element|Node)/)
      assertCleanLocalText(`skills get ${topic.name}`, output)
    }

    const loftCliGuide = await runSkillsCli(['skills', 'get', 'agent-loft-cli'])
    expect(loftCliGuide).toContain('`agent-loft` CLI')
    expect(loftCliGuide).toContain('AGENT_LOFT')
    expect(loftCliGuide).not.toContain('slack-cards.md')
    expect(loftCliGuide).not.toContain('references/artifacts.md')
    expect(loftCliGuide).not.toContain('references/skill-sharing.md')
  })

  it('unconditionally disables cloud artifact/skill publishing across default settings, legacy sharing=true, and explicit --reference calls', async () => {
    const defaultSettings = createGlobalSettingsFixture() as unknown as Record<string, unknown>
    const legacySharingOnSettings = {
      ...defaultSettings,
      artifactSharingEnabled: true,
      agentSkillSharingEnabled: true
    }

    for (const [caseName, settings] of [
      ['default settings', defaultSettings],
      ['legacy sharing=true', legacySharingOnSettings]
    ] as const) {
      const enabled = await readEnabledHostCapabilities(
        makeMockSkillGetContext(new Map(), settings)
      )
      expect([...enabled], caseName).toEqual([])

      const fullGuide = await runSkillGetHandlerWithSettings(
        new Map<string, string | boolean>([
          ['topic', 'agent-loft-cli'],
          ['full', true]
        ]),
        settings
      )
      assertCleanLocalText(`skills get agent-loft-cli --full (${caseName})`, fullGuide)
      expect(fullGuide, caseName).not.toContain('references/artifacts.md')
      expect(fullGuide, caseName).not.toContain('references/skill-sharing.md')

      const refsList = await runSkillGetHandlerWithSettings(
        new Map<string, string | boolean>([
          ['topic', 'agent-loft-cli'],
          ['references', true]
        ]),
        settings
      )
      const listed = refsList.trim().split('\n')
      expect(listed, caseName).not.toContain('artifacts')
      expect(listed, caseName).not.toContain('skill-sharing')
      expect(listed, caseName).toContain('google-setup')
      expect(listed, caseName).toContain('plugins')
      expect(listed, caseName).toContain('bots')

      for (const gatedRef of ['artifacts', 'skill-sharing'] as const) {
        await expect(
          runSkillGetHandlerWithSettings(
            new Map<string, string | boolean>([
              ['topic', 'agent-loft-cli'],
              ['reference', gatedRef]
            ]),
            settings
          ),
          `--reference ${gatedRef} (${caseName})`
        ).rejects.toThrow(
          `Reference "${gatedRef}" for agent-loft-cli is unavailable: the Agent Loft feature it covers is turned off on this host.`
        )
      }
    }
  })

  it('serves clean local-only --reference outputs across every available bundled reference', async () => {
    let referenceCount = 0
    for (const guide of BUNDLED_SKILL_GUIDES) {
      const disabledRefs = DISABLED_REFERENCES_BY_TOPIC[guide.name] ?? new Set<string>()
      for (const reference of guide.references) {
        if (disabledRefs.has(reference.name)) {
          continue
        }
        referenceCount += 1
        const output = await runSkillsCli([
          'skills',
          'get',
          guide.name,
          '--reference',
          reference.name
        ])
        expect(output).toBe(reference.markdown)
        expect(output).not.toMatch(/\bORCA\b/)
        expect(output).not.toMatch(/\bOrca\b(?!WorkerApi|FrameApi|Events|Element|Node)/)
        assertCleanLocalText(`skills get ${guide.name} --reference ${reference.name}`, output)
      }
    }
    expect(referenceCount).toBeGreaterThanOrEqual(27)

    const googleSetup = await runSkillsCli([
      'skills',
      'get',
      'agent-loft-cli',
      '--reference',
      'google-setup'
    ])
    expect(googleSetup).toContain("your owner's own app home page URL")
    expect(googleSetup).not.toContain('onorca.dev')

    const pluginsRef = await runSkillsCli([
      'skills',
      'get',
      'agent-loft-cli',
      '--reference',
      'plugins'
    ])
    expect(pluginsRef).toContain('AGENT_LOFT plugin install <dir>')
    expect(pluginsRef).not.toContain('plugin catalog')
    expect(pluginsRef).not.toContain('plugin update')

    const manifestRef = await runSkillsCli([
      'skills',
      'get',
      'agent-loft-plugin-authoring',
      '--reference',
      'manifest'
    ])
    expect(manifestRef).toContain('Local folder installs derive the publisher as `local`.')
    expect(manifestRef).not.toContain('Git URL installs')
    expect(manifestRef).not.toContain('official catalog')

    const botsRef = await runSkillsCli(['skills', 'get', 'agent-loft-cli', '--reference', 'bots'])
    expect(botsRef).toContain('AGENT_LOFT bot tools')
    expect(botsRef).toContain("AGENT_LOFT bot reply --text '...'")
    expect(botsRef).toContain('AGENT_LOFT bot reply --text-file <path>')
    expect(botsRef).not.toContain('bot connectors')
    expect(botsRef).not.toMatch(/\bbot reply\b[^\n]*--(?:file|note|react)\b/)
  })

  it('keeps skills/*/SKILL.md projections, current-manifest.json, released-digests.json and BUNDLED_SKILL_SOURCES in sync', () => {
    const currentManifest = JSON.parse(
      readFileSync(resolve(REPO_ROOT, 'resources/skills/current-manifest.json'), 'utf8')
    ) as {
      skills: Array<{
        name: string
        sourcePath: string
        files: Array<{ path: string; textNormalizedSha256: string }>
      }>
    }
    const releasedDigests = JSON.parse(
      readFileSync(resolve(REPO_ROOT, 'resources/skills/released-digests.json'), 'utf8')
    ) as {
      skills: Record<string, string[]>
    }

    expect(BUNDLED_SKILL_SOURCES.length).toBe(currentManifest.skills.length)
    for (const entry of currentManifest.skills) {
      const skillFile = readFileSync(
        resolve(REPO_ROOT, entry.sourcePath, 'SKILL.md'),
        'utf8'
      ).replace(/\r\n/g, '\n')
      const digest = createHash('sha256').update(Buffer.from(skillFile, 'utf8')).digest('hex')
      const manifestFile = entry.files.find((file) => file.path === 'SKILL.md')
      expect(manifestFile?.textNormalizedSha256).toBe(digest)
      expect(releasedDigests.skills[entry.name]).toContain(digest)

      const source = BUNDLED_SKILL_SOURCES.find((item) => item.name === entry.name)
      expect(source?.text).toBe(skillFile)
      expect(source?.releasedDigests).toContain(digest)
      expect(skillFile).toContain(
        'If the `AGENT_LOFT_CLI_COMMAND` environment variable is set, use its value.'
      )
      expect(skillFile).toContain('Otherwise, use `agent-loft` if it is available on `PATH`')
      expect(skillFile).toContain('command -v agent-loft')
      expect(skillFile).toContain('Get-Command agent-loft')
      expect(skillFile).toContain('fall back to `orca`')
      expect(skillFile).toContain('AGENT_LOFT skills get')
    }
  })
})

it('rejects the eight pre-1.7.0 names with a rename hint and ships no orca-* shells', async () => {
  const list = JSON.parse(await runSkillsCli(['skills', 'list', '--json']))
  const names = list.topics.map((entry: { name: string }) => entry.name)
  const guides = await loadCanonicalGuides()
  for (const suffix of [
    'cli',
    'computer-use',
    'emulator',
    'emulator-android',
    'jira',
    'linear',
    'per-workspace-env',
    'plugin-authoring'
  ]) {
    const old = 'orca-' + suffix
    const name = 'agent-loft-' + suffix
    expect(names.filter((key: string) => key === name)).toEqual([name])
    expect(names).not.toContain(old)
    expect(() => requireTopic(new Map([['topic', old]]), guides)).toThrow(
      `Skill topic "${old}" was renamed to "${name}" in Agent Loft 1.7.0. Run \`agent-loft skills get ${name}\`.`
    )
    expect(existsSync(resolve(REPO_ROOT, 'skills', old))).toBe(false)
  }
})
