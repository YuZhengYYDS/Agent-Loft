import { getOrcaCliCommandNameForPlatform, skipsLinuxOrcaCliRename } from './orca-cli-command-name'

function currentPlatform(): NodeJS.Platform {
  if (typeof process !== 'undefined' && typeof process.platform === 'string') {
    return process.platform
  }
  const agent = typeof navigator === 'undefined' ? '' : navigator.userAgent
  return /Mac/.test(agent) ? 'darwin' : /Windows/.test(agent) ? 'win32' : 'linux'
}

/** The CLI a person or agent on this host types; macOS has only `agent-loft` since 1.7.0. */
export function hostCliCommand(platform: NodeJS.Platform = currentPlatform()): string {
  if (platform === 'linux' && skipsLinuxOrcaCliRename(false)) {
    return 'orca'
  }
  return getOrcaCliCommandNameForPlatform(platform).replace(/\.(cmd|exe)$/, '')
}
