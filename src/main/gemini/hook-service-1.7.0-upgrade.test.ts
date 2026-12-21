import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { POSIX_LOFT_PANE_GUARD } from '../agent-hooks/installation/commands/posix-hook-command'
import { geminiHookService, getManagedScript } from './hook-service'
import { LEGACY_PANE_ENV_NAMES } from '../../shared/legacy/orca-persisted-names'

const OLD_PANE = LEGACY_PANE_ENV_NAMES.AGENT_LOFT_PANE_KEY
const PANE_GUARD_1_7_0 = `[ -n "\${${OLD_PANE}-}\${${LEGACY_PANE_ENV_NAMES.AGENT_LOFT_AGENT_PANE}-}" ]`
const USER_HOOK = { hooks: [{ type: 'command', command: 'echo mine' }] }

describe.skipIf(process.platform === 'win32')('upgrading Gemini hooks from 1.7.0', () => {
  let home = ''
  beforeEach(() => {
    home = mkdtempSync(join(tmpdir(), 'agent-loft-gemini-upgrade-'))
    vi.stubEnv('HOME', home)
  })
  afterEach(() => {
    vi.unstubAllEnvs()
    rmSync(home, { recursive: true, force: true })
  })

  it('rewrites the 1.7.0 script and registrations and keeps the user’s own settings', async () => {
    const scriptPath = join(home, '.agent-loft', 'agent-hooks', 'gemini-hook.sh')
    const settingsPath = join(home, '.gemini', 'settings.json')
    mkdirSync(join(home, '.agent-loft', 'agent-hooks'), { recursive: true })
    mkdirSync(join(home, '.gemini'))
    // 1.7.0 wrote the same body with no AGENT_LOFT_* preamble and an ORCA_*-only pane guard.
    const script170 = getManagedScript()
    writeFileSync(scriptPath, script170, { mode: 0o755 })
    geminiHookService.install()
    const command170 = JSON.parse(
      readFileSync(settingsPath, 'utf8')
    ).hooks.BeforeTool[0].hooks[0].command.replace(POSIX_LOFT_PANE_GUARD, PANE_GUARD_1_7_0)
    writeFileSync(scriptPath, script170)
    writeFileSync(
      settingsPath,
      JSON.stringify({
        theme: 'Dark',
        hooks: {
          BeforeTool: [USER_HOOK, { hooks: [{ type: 'command', command: command170 }] }],
          AfterAgent: [{ hooks: [{ type: 'command', command: command170 }] }]
        }
      })
    )

    await geminiHookService.refreshManagedScripts()
    expect(geminiHookService.install()).toMatchObject({ state: 'installed' })

    const script = readFileSync(scriptPath, 'utf8')
    expect(script).not.toBe(script170)
    expect(script).toContain(`then export AGENT_LOFT_PANE_KEY="$${OLD_PANE}"; fi`)
    const settings = JSON.parse(readFileSync(settingsPath, 'utf8'))
    expect(settings.theme).toBe('Dark')
    expect(settings.hooks.BeforeTool[0]).toEqual(USER_HOOK)
    const commands = Object.values(settings.hooks).flatMap((definitions) =>
      (definitions as (typeof USER_HOOK)[]).flatMap((d) => d.hooks.map((h) => h.command))
    )
    expect(commands).not.toContain(command170)
    expect(commands.filter((c) => c !== 'echo mine')).toHaveLength(4)
    expect(commands.every((c) => c === 'echo mine' || c.includes('AGENT_LOFT_PANE_KEY'))).toBe(true)
  })
})
