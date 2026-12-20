import { getAppEnvironment, hasAppEnvironment } from '../app-lifecycle/app-environment'
import { getLoftCliCommandNameForPlatform, skipsLinuxLoftCliRename } from './orca-cli-command-name'

function currentPlatform(): NodeJS.Platform {
  if (typeof process !== 'undefined' && typeof process.platform === 'string') {
    return process.platform
  }
  const agent = typeof navigator === 'undefined' ? '' : navigator.userAgent
  return /Mac/.test(agent) ? 'darwin' : /Windows/.test(agent) ? 'win32' : 'linux'
}

function commandName(file: string): string {
  return (file.split(/[\\/]/).pop() ?? file).replace(/\.(cmd|exe)$/i, '')
}

/** The CLI a person or agent on this host types; macOS has only `agent-loft` since 1.7.0. */
export function hostCliCommand(platform: NodeJS.Platform = currentPlatform()): string {
  const host = hasAppEnvironment() ? getAppEnvironment() : null
  if (host && !host.isPackaged()) {
    return 'orca-dev'
  }
  // A headless host names the launcher it published (Windows serve still writes orca.exe).
  const launcher = host?.getCliLauncherPath?.()
  if (launcher) {
    return commandName(launcher)
  }
  if (platform === 'linux' && skipsLinuxLoftCliRename(false)) {
    return 'orca'
  }
  // Windows keeps what its build ships; packaging/windows/81-launcher.patch renames it there.
  return commandName(getLoftCliCommandNameForPlatform(platform))
}
