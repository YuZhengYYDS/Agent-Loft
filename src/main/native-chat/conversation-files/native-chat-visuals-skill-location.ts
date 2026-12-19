// Resolve on the execution host; a client’s install paths are meaningless remotely.

import { access } from 'node:fs/promises'
import { join } from 'node:path'
import { getAppEnvironment, hasAppEnvironment } from '../../../shared/app-lifecycle/app-environment'
import {
  currentWorkerEntryLayout,
  resolveDevCheckoutRoot
} from '../../worker-threads/worker-thread-entry-path'
import type { NativeChatSkillRoot } from '../native-chat-skill-roots'

const PLUGIN_DIR_NAME = 'native-chat-visuals'
export const NATIVE_CHAT_VISUALS_SKILL_NAME = 'agent-loft-chat-visuals'

/** Its pluginDir contains .claude-plugin/plugin.json and skills/<name>/SKILL.md. */
export type NativeChatVisualsSkillLocation = NativeChatSkillRoot & { legacy?: true }

function candidatePluginDirs(): string[] {
  const candidates: string[] = []
  if (process.resourcesPath) {
    candidates.push(join(process.resourcesPath, PLUGIN_DIR_NAME))
  }
  const packaged = hasAppEnvironment() && getAppEnvironment().isPackaged()
  if (packaged) {
    // Plain-Node orcad uses its app root; packaged installs must never fall back to launch-directory checkouts.
    candidates.push(join(getAppEnvironment().getAppPath(), PLUGIN_DIR_NAME))
    return candidates
  }
  for (const root of [
    hasAppEnvironment() ? getAppEnvironment().getAppPath() : null,
    // Never process.cwd(): a cloned repo could plant resources/native-chat-visuals skills there.
    resolveDevCheckoutRoot(currentWorkerEntryLayout(__dirname))
  ]) {
    if (root) {
      candidates.push(join(root, 'resources', PLUGIN_DIR_NAME))
    }
  }
  return candidates
}

async function isComplete(pluginDir: string, name: string): Promise<boolean> {
  try {
    await Promise.all([
      access(join(pluginDir, '.claude-plugin', 'plugin.json')),
      access(join(pluginDir, 'skills', name, 'SKILL.md'))
    ])
    return true
  } catch {
    return false
  }
}

let found: NativeChatVisualsSkillLocation | null = null

/** Cache only found locations so missing plugins can appear later. */
export async function resolveNativeChatVisualsSkillLocation(
  candidates: readonly string[] = candidatePluginDirs()
): Promise<NativeChatVisualsSkillLocation | null> {
  if (found) {
    return found
  }
  for (const pluginDir of candidates) {
    if (await isComplete(pluginDir, NATIVE_CHAT_VISUALS_SKILL_NAME)) {
      found = { pluginDir, skillsRoot: join(pluginDir, 'skills') }
      return found
    }
    if (await isComplete(pluginDir, 'orca-chat-visuals')) {
      found = { pluginDir, skillsRoot: join(pluginDir, 'skills'), legacy: true }
      return found
    }
  }
  return null
}
