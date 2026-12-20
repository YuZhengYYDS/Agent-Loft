import { hkdfSync } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { LEGACY_DAEMON_START_KEY_INFO } from '../../../../shared/legacy/orca-persisted-names'
import type { DaemonEndpointIdentity } from '../../protocol/daemon-hello-protocol'

const DAEMON_START_BASE_KEY_INFO = 'agent-loft daemon-client-start-key v1'

/** The daemon's auth token, or '' when it is missing so the endpoint is still probed. */
export function readDaemonClientToken(tokenPath: string): string {
  try {
    return readFileSync(tokenPath, 'utf-8').trim()
  } catch (error) {
    if ((error as NodeJS.ErrnoException | null)?.code === 'ENOENT') {
      return ''
    }
    throw error
  }
}

/** Zeroes any prior start key and derives a 32-byte start-bound base key from an authenticated hello token. */
export function replaceAuthenticatedStartBaseKey(
  previous: Buffer | null,
  token: string,
  daemon: Pick<DaemonEndpointIdentity, 'launchNonce' | 'loftStartKey'> | null | undefined
): Buffer | null {
  previous?.fill(0)
  const launchNonce = daemon?.launchNonce
  if (!token || !launchNonce) {
    return null
  }
  // A daemon 1.7.x started keyed the agents it kept under the old derivation.
  const info = daemon?.loftStartKey ? DAEMON_START_BASE_KEY_INFO : LEGACY_DAEMON_START_KEY_INFO
  const seed = Buffer.from(token, 'utf8')
  try {
    return Buffer.from(hkdfSync('sha256', seed, launchNonce, info, 32))
  } finally {
    seed.fill(0)
  }
}

/** Derives a 32-byte purpose-separated key from a start-bound base key. */
export function derivePurposeStartKey(
  baseKey: Buffer | null,
  launchNonce: string | undefined,
  purpose: string
): { launchNonce: string; key: Buffer } | null {
  if (!baseKey || !launchNonce || !purpose) {
    return null
  }
  return {
    launchNonce,
    key: Buffer.from(hkdfSync('sha256', baseKey, launchNonce, purpose, 32))
  }
}

/** Zeroes an in-memory start key buffer and returns null. */
export function clearStartKey(key: Buffer | null): null {
  key?.fill(0)
  return null
}
