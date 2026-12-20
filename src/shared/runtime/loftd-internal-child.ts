import { basename } from 'node:path'
import { LEGACY_WIRE_INTERNAL_CHILD_FLAG } from '../legacy/orca-persisted-names'

export const LOFT_INTERNAL_CHILD_FLAG = '--loft-internal-child'
// 1.7.x binaries (remote hosts, rollback slots) only know the legacy flag; switch in 1.9.0.
export const LOFT_INTERNAL_CHILD_SENT_FLAG = LEGACY_WIRE_INTERNAL_CHILD_FLAG

export function isLoftInternalChildFlag(arg: string | undefined): boolean {
  return arg === LOFT_INTERNAL_CHILD_FLAG || arg === LEGACY_WIRE_INTERNAL_CHILD_FLAG
}

export const LOFT_INTERNAL_CHILD_NAMES = [
  'cli',
  'daemon-entry',
  'daemon-relay-entry',
  'session-scanner-service-entry',
  'computer-sidecar',
  'backend-entry',
  'utility-worker-host-entry',
  'plugin-host-entry',
  'run-script',
  'stdio-bridge',
  'read-readiness-pid',
  'owner-admission'
] as const

export type LoftInternalChildName = (typeof LOFT_INTERNAL_CHILD_NAMES)[number]

const INTERNAL_CHILD_NAME_SET: ReadonlySet<string> = new Set(LOFT_INTERNAL_CHILD_NAMES)

const ENTRY_FILENAME_TO_CHILD_NAME: Readonly<Record<string, LoftInternalChildName>> = {
  'cli-entry.js': 'cli',
  'cli-entry.cjs': 'cli',
  'cli-entry.ts': 'cli',
  'daemon-entry.js': 'daemon-entry',
  'daemon-entry.cjs': 'daemon-entry',
  'daemon-entry.ts': 'daemon-entry',
  'daemon-relay-entry.js': 'daemon-relay-entry',
  'daemon-relay-entry.cjs': 'daemon-relay-entry',
  'daemon-relay-entry.ts': 'daemon-relay-entry',
  'session-scanner-service-entry.js': 'session-scanner-service-entry',
  'session-scanner-service-entry.cjs': 'session-scanner-service-entry',
  'session-scanner-service-entry.ts': 'session-scanner-service-entry',
  'computer-sidecar.js': 'computer-sidecar',
  'computer-sidecar.cjs': 'computer-sidecar',
  'computer-sidecar.ts': 'computer-sidecar',
  'utility-worker-host-entry.js': 'utility-worker-host-entry',
  'utility-worker-host-entry.cjs': 'utility-worker-host-entry',
  'utility-worker-host-entry.ts': 'utility-worker-host-entry',
  'plugin-host-entry.js': 'plugin-host-entry',
  'plugin-host-entry.cjs': 'plugin-host-entry',
  'plugin-host-entry.ts': 'plugin-host-entry'
}

export function isLoftInternalChildName(value: string): value is LoftInternalChildName {
  return INTERNAL_CHILD_NAME_SET.has(value)
}

export function resolveLoftInternalChildName(
  entryPathOrName: string
): LoftInternalChildName | null {
  if (isLoftInternalChildName(entryPathOrName)) {
    return entryPathOrName
  }
  return ENTRY_FILENAME_TO_CHILD_NAME[basename(entryPathOrName)] ?? null
}

export function buildLoftInternalChildArgs(
  childName: LoftInternalChildName,
  args: readonly string[] = []
): string[] {
  return [LOFT_INTERNAL_CHILD_SENT_FLAG, childName, ...args]
}
