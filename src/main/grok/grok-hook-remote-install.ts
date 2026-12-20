import type { SFTPWrapper } from 'ssh2'

import type { AgentHookInstallStatus } from '../../shared/agent-hook-listener/configuration/agent-hook-types'
import { wrapPosixHookCommand } from '../agent-hooks/installation/commands/posix-hook-command'
import {
  readHooksJsonRemote,
  writeHooksJsonRemote
} from '../agent-hooks/installation/configuration/hooks-json-remote'
import { writeManagedScriptRemote } from '../agent-hooks/installation/scripts/managed-script-write-remote'
import { buildInstalledGrokConfig } from './grok-hook-config'
import { GROK_HOME_ENVELOPE_MAX_LENGTH } from './windows-grok-hook-script'
import { LOFT_AGENT_CONFIG_NAMES, LOFT_AGENT_HOOKS_DIR } from '../../shared/loft-persisted-names'
import { createManagedCommandMatcher } from '../agent-hooks/installation/commands/managed-hook-command-matching'
import { retireLegacyHookFileRemote } from '../agent-hooks/installation/configuration/legacy-hook-file'
import { LEGACY_GROK_HOOK_FILE } from '../../shared/legacy/orca-persisted-names'

function status(configPath: string, detail: string | null = null): AgentHookInstallStatus {
  return {
    agent: 'grok',
    state: detail ? 'error' : 'not_installed',
    configPath,
    managedHooksPresent: false,
    detail
  }
}

function remoteGrokHome(remoteHome: string, remoteGrokHome?: string): string {
  const home = remoteHome.replace(/\/+$/, '') || remoteHome
  const candidate = remoteGrokHome?.trim()
  if (
    candidate &&
    candidate === remoteGrokHome &&
    candidate.startsWith('/') &&
    !candidate.includes('\\') &&
    candidate.length <= GROK_HOME_ENVELOPE_MAX_LENGTH &&
    !Array.from(candidate).some((character) => {
      const code = character.charCodeAt(0)
      return code <= 0x1f || code === 0x7f
    })
  ) {
    return candidate.replace(/\/+$/, '') || '/'
  }
  return `${home}/.grok`
}

export async function installRemoteGrokHook(
  sftp: SFTPWrapper,
  remoteHome: string,
  remoteGrokHomeDir: string | undefined,
  script: string
): Promise<AgentHookInstallStatus> {
  const home = remoteHome.replace(/\/$/, '')
  const hooksDir = `${remoteGrokHome(home, remoteGrokHomeDir)}/hooks`
  const configPath = `${hooksDir}/${LOFT_AGENT_CONFIG_NAMES.grokHookFile}`
  const scriptPath = `${home}${LOFT_AGENT_HOOKS_DIR}grok-hook.sh`
  try {
    const config = await readHooksJsonRemote(sftp, configPath)
    if (!config) {
      return status(configPath, 'Could not parse remote Grok hook config')
    }
    buildInstalledGrokConfig(config, wrapPosixHookCommand(scriptPath), 'grok-hook.sh')
    await writeManagedScriptRemote(sftp, scriptPath, script)
    await writeHooksJsonRemote(sftp, configPath, config)
    await retireLegacyHookFileRemote(
      sftp,
      `${hooksDir}/${LEGACY_GROK_HOOK_FILE}`,
      createManagedCommandMatcher('grok-hook.sh')
    )
    return {
      agent: 'grok',
      state: 'installed',
      configPath,
      managedHooksPresent: true,
      detail: null
    }
  } catch (error) {
    return status(configPath, error instanceof Error ? error.message : String(error))
  }
}
