import { existsSync, mkdirSync } from 'node:fs'
import { isAbsolute, join, relative, resolve } from 'node:path'
import { resolveOpenCodeConfigDirectory } from '../../../shared/agent-launch/plugins/opencode/opencode-config-directory'
import { isInstalledOpenCodePluginCurrent } from '../../../shared/agent-launch/plugins/opencode/opencode-installed-plugin'
import { writeCanonicalOpenCodePluginAtomically } from '../../../shared/agent-launch/plugins/opencode/opencode-plugin-atomic-write'
import { writeOpenCodeTuiPlugin } from '../../../shared/agent-launch/plugins/opencode/opencode-tui-plugin-install'
import {
  LEGACY_OPENCODE_PLUGIN_FILE_BY_CURRENT,
  removeLegacyOpenCodeStatusPlugin
} from '../../../shared/agent-launch/plugins/opencode/opencode-legacy-plugins'
import { LOFT_AGENT_CONFIG_NAMES } from '../../../shared/loft-persisted-names'

const RELAY_HOOKS_DIR = '.orca-relay'

export type OpenCodeAgent = 'opencode' | 'opencode2'

export function installOpenCodePluginInCanonicalConfig(
  source: string,
  agent: OpenCodeAgent,
  environment: NodeJS.ProcessEnv | Record<string, string>,
  homeDir: string,
  onlyIfInstalled = false
): boolean {
  try {
    const configDir = resolveOpenCodeConfigDirectory(environment, homeDir)
    const pluginFileName =
      agent === 'opencode2'
        ? LOFT_AGENT_CONFIG_NAMES.opencode2StatusPlugin
        : LOFT_AGENT_CONFIG_NAMES.opencodeStatusPlugin
    const pluginPath = join(configDir, 'plugins', pluginFileName)
    const legacyPath = join(
      configDir,
      'plugins',
      LEGACY_OPENCODE_PLUGIN_FILE_BY_CURRENT[pluginFileName]
    )
    if (onlyIfInstalled && !existsSync(pluginPath) && !existsSync(legacyPath)) {
      return false
    }
    mkdirSync(join(configDir, 'plugins'), { recursive: true })
    writeOpenCodeTuiPlugin(join(configDir, 'plugins'), pluginFileName, source)
    if (!isInstalledOpenCodePluginCurrent(pluginPath, source)) {
      writeCanonicalOpenCodePluginAtomically(pluginPath, source)
    }
    removeLegacyOpenCodeStatusPlugin(configDir, pluginFileName, 'canonical')
    return true
  } catch (err) {
    process.stderr.write(
      `[plugin-overlay] failed to install ${agent} plugin: ${err instanceof Error ? err.message : String(err)}\n`
    )
    return false
  }
}

export function isRelayOpenCodeOverlayPath(path: string, homeDir: string): boolean {
  const relayRoot = resolve(homeDir, RELAY_HOOKS_DIR)
  const candidate = resolve(isAbsolute(path) ? path : join(homeDir, path))
  const relativePath = relative(relayRoot, candidate)
  return relativePath === '' || (!relativePath.startsWith('..') && !isAbsolute(relativePath))
}
