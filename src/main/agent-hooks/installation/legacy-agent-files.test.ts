// 1.7.x files Agent Loft left in other programs' folders: each moves to its 1.8.0 name or goes,
// a user's file under the same name stays, and a second run changes nothing.
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  LEGACY_AGENT_STATUS_EXTENSION_FILE,
  LEGACY_ANTIGRAVITY_HOOK_BUNDLE,
  LEGACY_CLAUDE_AGENT_VIEW_COMMAND,
  LEGACY_CLAUDE_AGENT_VIEW_FILE,
  LEGACY_CLAUDE_AGENT_VIEW_OWNER,
  LEGACY_CODEX_HOOKS_BACKUP_FILE,
  LEGACY_OPENCODE_STATUS_PLUGIN_FILE,
  LEGACY_PI_MANAGED_EXTENSION_MARKER,
  LEGACY_PI_TITLEBAR_EXTENSION_FILE
} from '../../../shared/legacy/orca-persisted-names'
import { LOFT_AGENT_CONFIG_NAMES } from '../../../shared/loft-persisted-names'
import { removeLegacyPiExtensions } from '../../../shared/agent-launch/plugins/pi/pi-managed-extension-names'
import { removeLegacyOpenCodeStatusPlugin } from '../../../shared/agent-launch/plugins/opencode/opencode-legacy-plugins'
import { moveLegacyCodexHooksBackup } from '../../codex/hooks/reconciliation/codex-real-home-hooks-json'
import {
  adoptLegacyClaudeAgentViewMarker,
  refreshClaudeAgentView
} from '../../claude/agent-view/agent-view-install'
import {
  buildInstalledConfig,
  createAntigravityManagedCommandMatcher,
  removeInstalledConfig
} from '../../antigravity/hooks-json-bundle'
import { ANTIGRAVITY_EVENTS, type AntigravityEvent } from '../../antigravity/hook-events'
import { refreshAntigravityHookEntries } from '../../antigravity/hook-entry-refresh'
import { getAntigravityPosixManagedCommand } from '../../antigravity/hook-command'
import type { HooksConfig } from './configuration/hook-config-schema'

const roots: string[] = []
afterEach(() => {
  for (const root of roots.splice(0)) {
    rmSync(root, { recursive: true, force: true })
  }
})

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'loft-legacy-agent-files-'))
  roots.push(dir)
  return dir
}

const listing = (dir: string): string[] => readdirSync(dir).sort()

describe('1.7.x files in agent folders', () => {
  it('Pi: drops the old managed extensions and keeps a user file under an old name', () => {
    const dir = tempDir()
    writeFileSync(
      join(dir, LEGACY_AGENT_STATUS_EXTENSION_FILE),
      `// ${LEGACY_PI_MANAGED_EXTENSION_MARKER}\nexport default () => {}\n`
    )
    writeFileSync(join(dir, LEGACY_PI_TITLEBAR_EXTENSION_FILE), '// my own spinner\n')
    writeFileSync(join(dir, LOFT_AGENT_CONFIG_NAMES.agentStatusExtensionFile), 'new')

    removeLegacyPiExtensions(dir)
    const after = listing(dir)
    removeLegacyPiExtensions(dir)

    expect(after).toEqual(
      [LOFT_AGENT_CONFIG_NAMES.agentStatusExtensionFile, LEGACY_PI_TITLEBAR_EXTENSION_FILE].sort()
    )
    expect(listing(dir)).toEqual(after)
  })

  it('OpenCode: drops the old status plugin only when it is ours', () => {
    const ours = tempDir()
    const plugins = join(ours, 'plugins')
    mkdirSync(plugins)
    writeFileSync(
      join(plugins, LEGACY_OPENCODE_STATUS_PLUGIN_FILE),
      'process.env.AGENT_LOFT_AGENT_HOOK_PORT'
    )
    removeLegacyOpenCodeStatusPlugin(ours, LOFT_AGENT_CONFIG_NAMES.opencodeStatusPlugin, 'overlay')
    expect(listing(plugins)).toEqual([])

    const user = tempDir()
    mkdirSync(join(user, 'plugins'))
    writeFileSync(
      join(user, 'plugins', LEGACY_OPENCODE_STATUS_PLUGIN_FILE),
      'export const mine = 1'
    )
    removeLegacyOpenCodeStatusPlugin(
      user,
      LOFT_AGENT_CONFIG_NAMES.opencodeStatusPlugin,
      'canonical'
    )
    expect(listing(join(user, 'plugins'))).toEqual([LEGACY_OPENCODE_STATUS_PLUGIN_FILE])
  })

  it('Codex: the hooks.json backup keeps its bytes under the new name', () => {
    const dir = tempDir()
    writeFileSync(join(dir, LEGACY_CODEX_HOOKS_BACKUP_FILE), '{"hooks":{"Stop":[]}}')
    moveLegacyCodexHooksBackup(dir)
    moveLegacyCodexHooksBackup(dir)
    expect(listing(dir)).toEqual([LOFT_AGENT_CONFIG_NAMES.codexHooksBackupFile])
    expect(readFileSync(join(dir, LOFT_AGENT_CONFIG_NAMES.codexHooksBackupFile), 'utf8')).toBe(
      '{"hooks":{"Stop":[]}}'
    )
  })

  it('Claude agent view: our marker moves; a file another tool wrote stays', () => {
    const dir = tempDir()
    const marker = { owner: LEGACY_CLAUDE_AGENT_VIEW_OWNER, chord: 'ctrl+g' }
    writeFileSync(join(dir, LEGACY_CLAUDE_AGENT_VIEW_FILE), JSON.stringify(marker))
    adoptLegacyClaudeAgentViewMarker(dir)
    adoptLegacyClaudeAgentViewMarker(dir)
    expect(listing(dir)).toEqual([LOFT_AGENT_CONFIG_NAMES.claudeAgentViewFile])
    expect(
      JSON.parse(readFileSync(join(dir, LOFT_AGENT_CONFIG_NAMES.claudeAgentViewFile), 'utf8'))
    ).toEqual(marker)

    const other = tempDir()
    writeFileSync(join(other, LEGACY_CLAUDE_AGENT_VIEW_FILE), '{"owner":"someone-else"}')
    adoptLegacyClaudeAgentViewMarker(other)
    expect(existsSync(join(other, LEGACY_CLAUDE_AGENT_VIEW_FILE))).toBe(true)
  })

  it("Antigravity: our hooks move to the new bundle; the user's entries stay where they were", () => {
    const command = (dir: string) => (event: AntigravityEvent) =>
      getAntigravityPosixManagedCommand(`/home/u/${dir}/agent-hooks/antigravity-hook.sh`, event)
    const legacy = command('.orca')
    const userEntry = { type: 'command', command: './my-hook.sh' }
    const raw = JSON.stringify({
      [LEGACY_ANTIGRAVITY_HOOK_BUNDLE]: {
        Stop: [{ type: 'command', command: legacy(ANTIGRAVITY_EVENTS[2]), timeout: 7 }, userEntry]
      },
      mine: { Stop: [userEntry] }
    })
    const install = (text: string): HooksConfig => {
      const config = JSON.parse(text) as HooksConfig
      buildInstalledConfig(
        config,
        command('.agent-loft'),
        createAntigravityManagedCommandMatcher(),
        30,
        text
      )
      return config
    }

    // Until an install moves them, startup keeps the 1.7.x hooks current where they are.
    const refreshed = JSON.parse(refreshAntigravityHookEntries(raw, command('.agent-loft'), 30))
    expect(refreshed[LEGACY_ANTIGRAVITY_HOOK_BUNDLE].Stop).toEqual([
      { type: 'command', command: command('.agent-loft')(ANTIGRAVITY_EVENTS[2]), timeout: 7 },
      userEntry
    ])

    const installed = install(raw)
    expect(installed[LEGACY_ANTIGRAVITY_HOOK_BUNDLE]).toEqual({ Stop: [userEntry] })
    expect(installed.mine).toEqual({ Stop: [userEntry] })
    const bundle = installed[LOFT_AGENT_CONFIG_NAMES.antigravityHookBundle] as HooksConfig
    expect(Object.keys(bundle)).toEqual(ANTIGRAVITY_EVENTS.map((event) => event.eventName))
    // A timeout tuned on the 1.7.x hook carries over.
    expect((bundle.Stop as unknown[])[0]).toEqual({
      type: 'command',
      command: command('.agent-loft')(ANTIGRAVITY_EVENTS[2]),
      timeout: 7
    })
    expect(install(JSON.stringify(installed))).toEqual(installed)

    // A 1.7.x app that writes its bundle again is cleaned the same way by removal.
    const again = {
      ...installed,
      [LEGACY_ANTIGRAVITY_HOOK_BUNDLE]: JSON.parse(raw)[LEGACY_ANTIGRAVITY_HOOK_BUNDLE]
    }
    expect(removeInstalledConfig(again, JSON.stringify(again))).toBe(true)
    expect(again).toEqual({
      [LEGACY_ANTIGRAVITY_HOOK_BUNDLE]: { Stop: [userEntry] },
      mine: { Stop: [userEntry] }
    })
  })

  it('Claude agent view: a binding to the old command follows the rename, nothing else changes', async () => {
    const dir = tempDir()
    const old = `command:${LEGACY_CLAUDE_AGENT_VIEW_COMMAND}`
    const text = (action: string) => `{
  // my bindings
  "bindings": [
    { "context": "Chat", "bindings": { "ctrl+k": "chat:clear",   "ctrl+alt+g": "${action}" } },
    { "context": "Global", "bindings": { "ctrl+alt+h": "${action}" } }
  ],
}
`
    writeFileSync(join(dir, 'keybindings.json'), text(old))
    await refreshClaudeAgentView(join(dir, 'settings.json'))
    const renamed = readFileSync(join(dir, 'keybindings.json'), 'utf8')
    expect(renamed).toBe(text('command:agent-loft-agent-view'))
    await refreshClaudeAgentView(join(dir, 'settings.json'))
    expect(readFileSync(join(dir, 'keybindings.json'), 'utf8')).toBe(renamed)
  })
})
