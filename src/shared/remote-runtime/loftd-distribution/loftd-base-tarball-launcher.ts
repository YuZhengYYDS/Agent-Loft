import { stat } from 'node:fs/promises'
import { join } from 'node:path'
import { LEGACY_IDE_CLI_COMMAND } from '../../legacy/orca-persisted-names'

/** A base server tarball's CLI launcher: 1.8.0 tarballs name it agent-loft, 1.7.x ones the Linux name. */
export async function statBaseTarballLauncher(root: string): Promise<void> {
  try {
    await stat(join(root, 'bin', 'agent-loft'))
  } catch {
    await stat(join(root, 'bin', LEGACY_IDE_CLI_COMMAND))
  }
}
