import { getAppEnvironment, hasAppEnvironment } from '../app-lifecycle/app-environment'
import { LOFT_CLI_COMMAND_NAME } from './orca-cli-command-name'

function commandName(file: string): string {
  return (file.split(/[\\/]/).pop() ?? file).replace(/\.(cmd|exe)$/i, '')
}

/** The CLI a person or agent on this host types. */
export function hostCliCommand(): string {
  const host = hasAppEnvironment() ? getAppEnvironment() : null
  if (host && !host.isPackaged()) {
    return 'orca-dev'
  }
  // A headless host names the launcher it published.
  const launcher = host?.getCliLauncherPath?.()
  return launcher ? commandName(launcher) : LOFT_CLI_COMMAND_NAME
}
