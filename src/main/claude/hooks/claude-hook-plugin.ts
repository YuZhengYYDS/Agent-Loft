import { existsSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { join } from 'node:path'
import { getAppEnvironment } from '../../../shared/app-lifecycle/app-environment'
import type { AgentHookInstallStatus } from '../../../shared/agent-hook-listener/configuration/agent-hook-types'
import { CLAUDE_HOOK_PLUGIN_NAME } from '../../../shared/agent-hook-listener/providers/claude/claude-hook-plugin'
import { LEGACY_CLAUDE_HOOK_PLUGIN } from '../../../shared/legacy/orca-persisted-names'
import type { HooksConfig } from '../../agent-hooks/installation/configuration/hook-config-schema'
import { writeHooksJsonAsync } from '../../agent-hooks/installation/configuration/hooks-json-write-async'
import { countLiveTerminals } from '../../daemon/providers/lifecycle/live-terminal-count'

const PLUGIN_MANIFEST = {
  name: CLAUDE_HOOK_PLUGIN_NAME,
  version: '1.0.0',
  description: 'Agent Loft agent status hooks for Claude config folders Agent Loft does not manage',
  author: { name: 'stablyai' },
  license: 'MIT'
}

// One write at a time, and only the latest request waits: a quick on/off toggle lands in order and a burst costs one pass.
let running = false
let pending: { label: string; run: () => Promise<void> } | null = null

function enqueue(label: string, run: () => Promise<void>): void {
  pending = { label, run }
  if (running) {
    return
  }
  running = true
  void (async () => {
    while (pending) {
      const next: { label: string; run: () => Promise<void> } = pending
      pending = null
      await next.run().catch((error: unknown) => {
        console.warn(`[agent-hooks] Claude hook plugin ${next.label} failed`, error)
      })
    }
    running = false
  })()
}

/** Fixed path, so a pane's env stays valid while the hook set changes underneath it. */
export function getClaudeHookPluginDir(userDataPath: string): string {
  return join(userDataPath, 'claude-hook-plugin', CLAUDE_HOOK_PLUGIN_NAME)
}

function legacyClaudeHookPluginDir(userDataPath: string): string {
  return join(userDataPath, 'claude-hook-plugin', LEGACY_CLAUDE_HOOK_PLUGIN)
}

/** A Claude started with a config folder Agent Loft never hooked loads these through its pane's shell function. */
export function publishClaudeHookPlugin(
  agent: AgentHookInstallStatus['agent'],
  buildHooks: () => HooksConfig['hooks']
): void {
  if (agent !== 'claude') {
    return
  }
  const userDataPath = getAppEnvironment().getPath('userData')
  const legacy = legacyClaudeHookPluginDir(userDataPath)
  enqueue('publish', async () => {
    const hooks = { hooks: buildHooks() ?? {} }
    const root = getClaudeHookPluginDir(userDataPath)
    await writeHooksJsonAsync(join(root, '.claude-plugin', 'plugin.json'), PLUGIN_MANIFEST)
    await writeHooksJsonAsync(join(root, 'hooks', 'hooks.json'), hooks)
    if (existsSync(legacy)) {
      await retireOrRefreshLegacyPlugin(legacy, hooks)
    }
  })
}

/**
 * A pane started by 1.7.x keeps the old folder in its environment, and its shell outlives app
 * upgrades through the daemon handover. The folder stays current while any terminal is alive and
 * goes once none is (panes report no start time, so "none alive" is the only safe proof).
 */
async function retireOrRefreshLegacyPlugin(legacy: string, hooks: HooksConfig): Promise<void> {
  if ((await countLiveTerminals()) === 0) {
    await rm(legacy, { recursive: true, force: true })
    return
  }
  await writeHooksJsonAsync(join(legacy, 'hooks', 'hooks.json'), hooks)
}

export function removeClaudeHookPlugin(agent: AgentHookInstallStatus['agent']): void {
  if (agent === 'claude') {
    const userDataPath = getAppEnvironment().getPath('userData')
    enqueue('removal', async () => {
      await rm(getClaudeHookPluginDir(userDataPath), { recursive: true, force: true })
      await rm(legacyClaudeHookPluginDir(userDataPath), { recursive: true, force: true })
    })
  }
}
