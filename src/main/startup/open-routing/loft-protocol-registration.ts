import type { App } from 'electron'

/**
 * Registers `agent-loft://` with Windows, which NSIS installs leave unregistered; macOS reads it from
 * Info.plist and Linux packages from the desktop entry. Only packaged desktop launches register,
 * so dev, test and serve runs never take over the machine's handler.
 */
export function registerLoftProtocolClient(
  app: Pick<App, 'isPackaged' | 'isDefaultProtocolClient' | 'setAsDefaultProtocolClient'>,
  options: { platform: NodeJS.Platform; desktopLaunch: boolean }
): boolean {
  if (options.platform !== 'win32' || !app.isPackaged || !options.desktopLaunch) {
    return false
  }
  let registered = false
  for (const scheme of ['agent-loft', 'orca']) {
    try {
      if (!app.isDefaultProtocolClient(scheme) && app.setAsDefaultProtocolClient(scheme)) {
        registered = true
      }
    } catch (error) {
      console.warn('[protocol] Failed to register links:', error)
    }
  }
  return registered
}
