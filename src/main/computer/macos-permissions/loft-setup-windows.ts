import { realpath } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { BUNDLE_ID } from '../../../shared/loft-build'
import { runProcess } from '@agent-loft/process-host'
import { readMacosBundleId } from '../../macos-permissions/macos-tcc-reset'
import { RuntimeClientError } from '../runtime-client-error'

export const COMPUTER_USE_BUNDLE_ID = `${BUNDLE_ID}.computer-use`

export async function closeExistingPermissionHelpers(helper: string): Promise<void> {
  const executable = await realpath(process.execPath)
  const host = resolve(executable, '../../..')
  const expected = join(host, 'Contents/Resources/Agent Loft Computer Use.app')
  const program = join(expected, 'Contents/MacOS/agent-loft-computer-use')
  if (
    executable !== join(host, 'Contents/MacOS/Agent Loft') ||
    helper !== expected ||
    (await realpath(helper)) !== expected ||
    (await realpath(program)) !== program ||
    (await readMacosBundleId(host)) !== BUNDLE_ID ||
    (await readMacosBundleId(helper)) !== COMPUTER_USE_BUNDLE_ID
  ) {
    throw new RuntimeClientError('accessibility_error', 'Unexpected Computer Use helper identity')
  }
  const result = await runProcess({
    program,
    args: ['--close-setup-windows', BUNDLE_ID],
    timeoutMs: 10_000
  })
  if (result.code !== 0) {
    throw new RuntimeClientError('accessibility_error', 'Could not close Computer Use setup windows')
  }
}
