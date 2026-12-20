import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  isManagedPiExtensionSource,
  PI_STATUS_EXTENSION_FILE,
  removeLegacyPiExtensions
} from '../../../shared/agent-launch/plugins/pi/pi-managed-extension-names'

export function writeRelayOmpStatusExtension(homeDir: string, source: string): string | null {
  const directory = join(homeDir, '.orca-relay', 'omp-managed-status-extension')
  try {
    mkdirSync(directory, { recursive: true })
    const path = join(directory, PI_STATUS_EXTENSION_FILE)
    try {
      if (!isManagedPiExtensionSource(readFileSync(path, 'utf8'))) {
        return null
      }
    } catch {
      // A missing file is safe to create.
    }
    writeFileSync(path, source)
    removeLegacyPiExtensions(directory)
    return path
  } catch (err) {
    process.stderr.write(
      `[plugin-overlay] failed to write OMP managed status extension: ${err instanceof Error ? err.message : String(err)}\n`
    )
    return null
  }
}
