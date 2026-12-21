import { describe, expect, it } from 'vitest'
import { createManagedCommandMatcher } from '../agent-hooks/installation/commands/managed-hook-command-matching'
import { wrapPosixHookCommand } from '../agent-hooks/installation/commands/posix-hook-command'
import {
  applyManagedKimiHooks,
  buildManagedKimiHooksBlock,
  KIMI_HOOK_EVENTS,
  readManagedKimiHookEvents,
  removeManagedKimiHooks,
  type ManagedCommandMatcher
} from './kimi-hook-config-toml'
import {
  LEGACY_KIMI_BLOCK_END,
  LEGACY_KIMI_BLOCK_START
} from '../../shared/legacy/orca-persisted-names'
import { LOFT_AGENT_CONFIG_NAMES } from '../../shared/loft-persisted-names'

const COMMAND =
  "if [ -x '/home/u/.agent-loft/agent-hooks/kimi-hook.sh' ]; then /bin/sh '/home/u/.agent-loft/agent-hooks/kimi-hook.sh'; fi"
const isManaged = (command: string | undefined): boolean =>
  typeof command === 'string' && command.includes('agent-hooks/kimi-hook.sh')
const START_MARKER = LOFT_AGENT_CONFIG_NAMES.kimiBlockStart

function install(
  configText: string,
  command = COMMAND,
  isManagedCommand: ManagedCommandMatcher = isManaged
): string {
  const next = applyManagedKimiHooks(configText, command, isManagedCommand)
  if (!next?.installed) {
    throw new Error('install produced TOML Kimi cannot load')
  }
  return next.text
}

/** Drops only the `# <<< ... <<<` line, the hand-edit that orphans the block. */
function deleteEndMarker(text: string): string {
  const end = LOFT_AGENT_CONFIG_NAMES.kimiBlockEnd.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return text.replace(new RegExp(String.raw`\r?\n${end}(?=\r?\n|$)`), '')
}

// #18861: an orphaned start marker used to make every following byte "managed".
describe('orphaned managed block ownership (#18861)', () => {
  const USER_TAIL = [
    '[providers."mine"]',
    'type = "openai"',
    'api_key = "sk-secret"',
    '',
    '[[hooks]]',
    'event = "Stop"',
    'command = "node my-own-hook.mjs"'
  ].join('\n')

  function orphanedWithUserTail(): string {
    const installed = install('default_model = "x"\n')
    return `${deleteEndMarker(installed)}\n${USER_TAIL}\n`
  }

  it('keeps user tables appended after an orphaned block through remove', () => {
    const { text, changed } = removeManagedKimiHooks(orphanedWithUserTail(), isManaged)
    expect(changed).toBe(true)
    expect(text).toContain('api_key = "sk-secret"')
    expect(text).toContain('command = "node my-own-hook.mjs"')
    expect(text).toContain('default_model = "x"')
    expect(text).not.toContain(START_MARKER)
    expect(text).not.toContain('agent-hooks/kimi-hook.sh')
  })

  it('reclaims a genuinely managed orphan table but stops at the first user line', () => {
    const orphan = [
      'default_model = "x"',
      '',
      START_MARKER,
      '[[hooks]]',
      `event = "Stop"`,
      `command = "${COMMAND.replaceAll('"', '')}"`,
      'timeout = 10',
      '[hand.written]',
      'value = "keep"',
      ''
    ].join('\n')
    const { text, changed } = removeManagedKimiHooks(orphan, isManaged)
    expect(changed).toBe(true)
    expect(text).toBe('default_model = "x"\n[hand.written]\nvalue = "keep"\n')
  })

  // Extent safety: a multi-line value means the table's end is not knowable by
  // line scanning, so splicing it would take the wrong bytes.
  it('fails closed on a table whose value spans lines', () => {
    const orphan = [
      START_MARKER,
      '[[hooks]]',
      'event = "Stop"',
      `command = "${COMMAND.replaceAll('"', '')}"`,
      'args = [',
      '  "a"',
      ']',
      ''
    ].join('\n')
    const { text } = removeManagedKimiHooks(orphan, isManaged)
    expect(text).toContain('args = [')
    expect(text).not.toContain(START_MARKER)
  })

  // TOML gaps do not end tables; removing a partial run would orphan later keys.
  it('fails closed when more keys follow a gap inside the table', () => {
    for (const gap of ['', '# note']) {
      const orphan = [
        START_MARKER,
        '[[hooks]]',
        'event = "Stop"',
        `command = "${COMMAND.replaceAll('"', '')}"`,
        gap,
        'timeout = 10',
        ''
      ].join('\n')
      const { text } = removeManagedKimiHooks(orphan, isManaged)
      expect(text).toContain('timeout = 10')
      expect(text).toContain('[[hooks]]')
      expect(text).not.toContain(START_MARKER)
    }
  })
})

describe('CRLF configs', () => {
  const userConfig = 'default_model = "kimi-k2.6"\r\n'

  it('keeps CRLF user bytes after an orphaned block', () => {
    const installed = install(userConfig)
    const orphaned = `${deleteEndMarker(installed)}\r\n[providers."mine"]\r\napi_key = "sk-secret"\r\n`
    const { text, changed } = removeManagedKimiHooks(orphaned, isManaged)
    expect(changed).toBe(true)
    expect(text).toContain('api_key = "sk-secret"')
    expect(text).not.toContain('agent-hooks/kimi-hook.sh')
    expect(text).not.toMatch(/[^\r]\n/)
  })
})

// #49505: Kimi drops its whole config when hooks is defined twice.
describe('inline hooks array', () => {
  const inline = [
    'default_model = "kimi-code/k3.1-pro"',
    `hooks = [{ event = "SessionStart", matcher = "^resume$", command = "${COMMAND}", timeout = 10 }]`,
    ''
  ].join('\n')

  it('refuses to append [[hooks]] tables Kimi would reject', () => {
    expect(applyManagedKimiHooks(inline, COMMAND, isManaged)).toBeNull()
    expect(applyManagedKimiHooks('[hooks]\nx = 1\n', COMMAND, isManaged)).toBeNull()
  })

  it('drops the block older installs appended beside the inline array', () => {
    const broken = `${inline}\n${buildManagedKimiHooksBlock(COMMAND)}\n`
    expect(applyManagedKimiHooks(broken, COMMAND, isManaged)).toEqual({
      text: inline,
      installed: false
    })
  })
})

describe('TOML basic-string command ownership', () => {
  const posixCommand = wrapPosixHookCommand('/home/u/.agent-loft/agent-hooks/kimi-hook.sh')
  const isManagedPosix = createManagedCommandMatcher('kimi-hook.sh')
  const installPosix = (configText: string): string =>
    install(configText, posixCommand, isManagedPosix)

  it('counts every event in the POSIX block Agent Loft writes', () => {
    const events = readManagedKimiHookEvents(
      buildManagedKimiHooksBlock(posixCommand),
      isManagedPosix
    )
    expect([...events].sort()).toEqual([...KIMI_HOOK_EVENTS].sort())
  })

  it('replaces the POSIX block on a second install instead of appending another', () => {
    const first = installPosix('default_model = "x"\n')
    const reinstalled = installPosix(deleteEndMarker(first))
    expect(reinstalled).toBe(first)
    expect(reinstalled.match(/^\[\[hooks\]\]$/gm)).toHaveLength(9)
  })
})

describe('1.7.x block', () => {
  const legacyBlock = buildManagedKimiHooksBlock(COMMAND)
    .replace(LOFT_AGENT_CONFIG_NAMES.kimiBlockStart, LEGACY_KIMI_BLOCK_START)
    .replace(LOFT_AGENT_CONFIG_NAMES.kimiBlockEnd, LEGACY_KIMI_BLOCK_END)
  const user = 'default_model = "x"\n\n[[hooks]]\nevent = "Stop"\ncommand = "node mine.mjs"\n'

  it('install swaps it for the new block, keeps user tables, and a rerun is a no-op', () => {
    const installed = install(`${user}\n${legacyBlock}\n`)
    expect(installed).not.toContain(LEGACY_KIMI_BLOCK_START)
    expect(installed).not.toContain(LEGACY_KIMI_BLOCK_END)
    expect(installed.startsWith(user)).toBe(true)
    expect(installed.match(/^\[\[hooks\]\]$/gm)).toHaveLength(KIMI_HOOK_EVENTS.length + 1)
    expect(install(installed)).toBe(installed)
  })

  it('remove strips it beside the new block', () => {
    const both = `${install(user)}\n${legacyBlock}\n`
    expect(removeManagedKimiHooks(both, isManaged).text).toBe(user)
  })
})
