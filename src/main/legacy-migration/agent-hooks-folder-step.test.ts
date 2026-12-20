import { execFileSync } from 'node:child_process'
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  LEGACY_COPILOT_HOOK_FILE,
  LEGACY_DOT_DIR,
  LEGACY_KIRO_HOOK_FILE
} from '../../shared/legacy/orca-persisted-names'
import { LOFT_AGENT_CONFIG_NAMES } from '../../shared/loft-persisted-names'
import { moveAgentHooksFolder, rewriteAgentHooksFolderReferences } from './agent-hooks-folder-step'

const roots: string[] = []

afterEach(() => {
  for (const root of roots.splice(0)) {
    rmSync(root, { recursive: true, force: true })
  }
})

function tempHome(): string {
  const root = mkdtempSync(join(tmpdir(), 'loft-agent-hooks-'))
  roots.push(root)
  return root
}

function write(path: string, content: string): void {
  mkdirSync(join(path, '..'), { recursive: true })
  writeFileSync(path, content)
}

const read = (path: string): string => readFileSync(path, 'utf8')
const run = (homeDir: string): unknown =>
  moveAgentHooksFolder({ homeDir, env: {}, platform: 'darwin', log: () => {} })

const OLD = `${LEGACY_DOT_DIR}/agent-hooks`
const NEW = '.agent-loft/agent-hooks'

describe('1.8.0/agent-hooks-folder', () => {
  it('moves the scripts and repoints only managed commands; user entries keep their bytes', () => {
    const home = tempHome()
    const oldScript = join(home, OLD, 'claude-hook.sh')
    write(oldScript, '#!/bin/sh\ncat > "$HOME/payload.json"\n')
    chmodSync(oldScript, 0o755)
    const managed = `if [ -x "\${HOME-}/${OLD}/claude-hook.sh" ]; then "\${HOME-}/${OLD}/claude-hook.sh"; fi`
    const user = 'echo "my own hook; see notes/.orcas/agent-hooks-ish"'
    const settings = join(home, '.claude', 'settings.json')
    const original = `{\n  "hooks": {\n    "Stop": [\n      { "hooks": [{ "type": "command", "command": ${JSON.stringify(managed)} }] },\n      { "hooks": [{ "type": "command", "command": ${JSON.stringify(user)} }] }\n    ]\n  },\n  "theme": "dark"\n}\n`
    write(settings, original)
    chmodSync(settings, 0o600)
    // Windows shapes: JSON-escaped and PowerShell literal paths.
    const cursor = join(home, '.cursor', 'hooks.json')
    write(
      cursor,
      `{"hooks":{"stop":[{"command":"C:\\\\Users\\\\me\\\\${LEGACY_DOT_DIR}\\\\agent-hooks\\\\cursor-hook.cmd"}]}}`
    )
    const copilotUser = '{"hooks":{"preToolUse":[{"bash":"./mine.sh"}]}}'
    write(join(home, '.copilot', 'hooks', 'mine.json'), copilotUser)
    write(
      join(home, '.copilot', 'hooks', LEGACY_COPILOT_HOOK_FILE),
      `{"bash":"$HOME/${OLD}/copilot-hook.sh"}`
    )
    write(join(home, '.kiro', 'hooks', LEGACY_KIRO_HOOK_FILE), '{"hooks":[]}')

    expect(run(home)).toEqual({ status: 'done' })

    expect(existsSync(join(home, OLD))).toBe(false)
    expect(read(join(home, NEW, 'claude-hook.sh'))).toContain('payload.json')
    const after = read(settings)
    expect(JSON.parse(after).hooks.Stop[0].hooks[0].command).toBe(
      `if [ -x "\${HOME-}/${NEW}/claude-hook.sh" ]; then "\${HOME-}/${NEW}/claude-hook.sh"; fi`
    )
    expect(JSON.parse(after).hooks.Stop[1].hooks[0].command).toBe(user)
    // Layout, key order and the user's text stay byte for byte.
    expect(after).toBe(original.replaceAll(OLD, NEW))
    expect(statSync(settings).mode & 0o777).toBe(0o600)
    expect(read(cursor)).toBe(
      '{"hooks":{"stop":[{"command":"C:\\\\Users\\\\me\\\\.agent-loft\\\\agent-hooks\\\\cursor-hook.cmd"}]}}'
    )
    expect(read(join(home, '.copilot', 'hooks', 'mine.json'))).toBe(copilotUser)
    expect(existsSync(join(home, '.copilot', 'hooks', LEGACY_COPILOT_HOOK_FILE))).toBe(false)
    expect(read(join(home, '.copilot', 'hooks', LOFT_AGENT_CONFIG_NAMES.copilotHookFile))).toBe(
      `{"bash":"$HOME/${NEW}/copilot-hook.sh"}`
    )
    expect(existsSync(join(home, '.kiro', 'hooks', LOFT_AGENT_CONFIG_NAMES.kiroHookFile))).toBe(
      true
    )

    // The rewritten command runs the moved script with the agent's payload.
    execFileSync('/bin/sh', ['-c', JSON.parse(after).hooks.Stop[0].hooks[0].command], {
      env: { HOME: home, PATH: '/usr/bin:/bin' },
      input: '{"hook_event_name":"Stop"}'
    })
    expect(read(join(home, 'payload.json'))).toBe('{"hook_event_name":"Stop"}')

    // A second run changes nothing.
    const snapshot = [settings, cursor].map(read)
    expect(run(home)).toEqual({ status: 'done' })
    expect([settings, cursor].map(read)).toEqual(snapshot)
  })

  it('keeps the new scripts when 1.7.x reinstalled the old folder, and repoints its commands again', () => {
    const home = tempHome()
    write(join(home, NEW, 'claude-hook.sh'), 'new')
    write(join(home, OLD, 'claude-hook.sh'), 'old')
    const settings = join(home, '.claude', 'settings.json')
    write(settings, `{"command":"\\"$HOME/${OLD}/claude-hook.sh\\""}`)

    expect(run(home)).toEqual({ status: 'done' })

    expect(read(join(home, NEW, 'claude-hook.sh'))).toBe('new')
    expect(read(settings)).toBe(`{"command":"\\"$HOME/${NEW}/claude-hook.sh\\""}`)
  })

  it('rewrites only whole path segments', () => {
    expect(rewriteAgentHooksFolderReferences(`x/my${OLD}/a`)).toBe(`x/my${OLD}/a`)
    expect(rewriteAgentHooksFolderReferences(`'${LEGACY_DOT_DIR}\\agent-hooks\\a.cmd'`)).toBe(
      "'.agent-loft\\agent-hooks\\a.cmd'"
    )
  })
})
