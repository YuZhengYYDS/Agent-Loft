import { createHash } from 'node:crypto'
import {
  LEGACY_PTY_HOST_PIPE_PREFIX,
  LEGACY_TERMINAL_HOST_PIPE_PREFIX
} from '../../../../shared/legacy/orca-persisted-names'
import { LOFT_PIPE_NAMES } from '../../../../shared/loft-persisted-names'
import { daemonUsesLoftNames } from '../../protocol/daemon-name-generation'

const runtimeDirHash = (runtimeDir: string): string =>
  createHash('sha256').update(runtimeDir).digest('hex').slice(0, 12)

/** Versioned so daemons with incompatible protocols never meet; keeps the released hashing. */
export function terminalHostPipeName(runtimeDir: string, protocolVersion: number): string {
  const prefix = daemonUsesLoftNames(protocolVersion)
    ? LOFT_PIPE_NAMES.terminalHostPrefix
    : LEGACY_TERMINAL_HOST_PIPE_PREFIX
  return `${prefix}${protocolVersion}-${runtimeDirHash(runtimeDir)}`
}

/** The detached PTY host keeps its 1.7.x pipe: a live one is handed over across updates. */
export function ptyHostPipeName(runtimeDir: string): string {
  return `${LEGACY_PTY_HOST_PIPE_PREFIX}${runtimeDirHash(runtimeDir)}`
}
