import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { LOFTD_SLOT_BINARY_CANDIDATES } from '../../shared/remote-runtime/loftd-distribution/loftd-slot-entry-names'
import { getAppEnvironment } from '../../shared/app-lifecycle/app-environment'
import { packagedBinaryName } from '../../shared/native-binary-names'

export function resolveProviderExecPath(platform: NodeJS.Platform = process.platform): string {
  const app = getAppEnvironment()
  if (!app.isPackaged()) {
    return join(
      app.getAppPath(),
      'native/provider-exec/.build',
      `${platform}-${process.arch}`,
      'orca-provider-exec'
    )
  }
  if (process.resourcesPath) {
    return platform === 'darwin'
      ? join(process.resourcesPath, '..', 'MacOS', packagedBinaryName('provider-exec', platform))
      : packagedLinuxProviderExecPath()
  }
  return loftdSlotProviderExecPath(app.getAppPath())
}

/** A server slot: 1.8.0 names it agent-loft-provider-exec; a 1.7.x slot (takeover, rollback) keeps orca-. */
export function loftdSlotProviderExecPath(slotDir: string): string {
  const paths = LOFTD_SLOT_BINARY_CANDIDATES.providerExec.map((name) =>
    join(slotDir, ...name.split('/'))
  )
  return paths.find((path) => existsSync(path)) ?? paths[0]!
}

/** Needs no AppEnvironment, so it also works during preflight in a packaged Linux build. */
export function packagedLinuxProviderExecPath(): string {
  return join(process.resourcesPath, 'bin', 'orca-provider-exec')
}
