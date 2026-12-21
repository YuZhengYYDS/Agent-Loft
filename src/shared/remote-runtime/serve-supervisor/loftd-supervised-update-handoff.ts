/** Files the standalone server and its `orca serve --supervise` parent exchange across a cutover. */
import { join } from 'node:path'
import type { LoftdHealth } from '../loftd-distribution/loftd-health-types'
import {
  LEGACY_SERVER_ENTRY_FILE,
  LEGACY_SERVER_LAUNCHER_FILE,
  LEGACY_SIDECAR_BINARY,
  LEGACY_TERMINAL_HOST_BINARY,
  LEGACY_WIRE_SERVE_SUPERVISOR_MESSAGE
} from '../../legacy/orca-persisted-names'
import { LOFT_HOST_INSTALL_NAMES } from '../../loft-persisted-names'
import {
  LOFTD_LAUNCHER_FILENAME,
  LOFTD_SERVER_ENTRY_FILENAME
} from '../loftd-distribution/loftd-artifacts'

export const LOFTD_REMOTE_DIRNAME = LOFT_HOST_INSTALL_NAMES.remoteDir
export const LOFTD_PENDING_ACTIVATION_FILENAME = LOFT_HOST_INSTALL_NAMES.pendingActivation
export const LOFTD_UPDATE_NOTICE_FILENAME = LOFT_HOST_INSTALL_NAMES.updateNotice

const TARBALL_SHARED_CORE_ARTIFACTS = [
  'out/cli/index.js',
  'out/package.json',
  'daemon-entry.js',
  '.version',
  '.runtime-node'
]

/** Version-stable slot files; a newer tarball's full manifest is unknown to an older supervisor. */
export const LOFTD_TARBALL_CORE_ARTIFACTS: readonly string[] = [
  LOFTD_LAUNCHER_FILENAME,
  LOFTD_SERVER_ENTRY_FILENAME,
  ...TARBALL_SHARED_CORE_ARTIFACTS
]

/** A 1.7.x slot's: a rollback base or the slot it replaces still has them. */
export const LEGACY_LOFTD_TARBALL_CORE_ARTIFACTS: readonly string[] = [
  LEGACY_SERVER_LAUNCHER_FILE,
  LEGACY_SERVER_ENTRY_FILE,
  ...TARBALL_SHARED_CORE_ARTIFACTS
]

/** The core files of the slot whose server entry is `serverEntry`. */
export function loftdTarballCoreArtifactsFor(serverEntry: string): readonly string[] {
  return serverEntry.split(/[\\/]/).pop() === LEGACY_SERVER_ENTRY_FILE
    ? LEGACY_LOFTD_TARBALL_CORE_ARTIFACTS
    : LOFTD_TARBALL_CORE_ARTIFACTS
}

/** Version-stable slot files for standalone Bun server tarballs (zero pinned Node); only older builds made them. */
export const LOFTD_STANDALONE_TARBALL_CORE_ARTIFACTS: readonly string[] = [
  'orcad',
  `bin/${LEGACY_TERMINAL_HOST_BINARY}`,
  `bin/${LEGACY_SIDECAR_BINARY}`,
  'bin/journal-file-lock',
  'out/cli/index.js',
  'out/package.json',
  'daemon-entry.js',
  '.version',
  '.build-hash'
]

type LoftdServerTarballIdentity = { appVersion: string; loftdVersion: string; target: string }

export type LoftdServerTarballManifest =
  | (LoftdServerTarballIdentity & { runtime: 'node'; nodeVersion: string })
  | (LoftdServerTarballIdentity & { runtime: 'standalone-bun' })

export type LoftdPendingActivationIntent = {
  schemaVersion: 1
  candidateVersion: string
  candidateAppVersion: string
  buildHash: string
  fromVersion: string
  requestedAt: string
  incumbentPid: number
}

/** Left by the supervisor for whichever server runs next, so a client waiting on `targetVersion` learns it failed. */
export type LoftdUpdateFailureNotice = {
  schemaVersion: 1
  failurePhase: 'install'
  targetVersion: string
  message: string
  failedAt: string
}

export function loftdPendingActivationPath(userDataPath: string): string {
  return join(userDataPath, LOFTD_REMOTE_DIRNAME, LOFTD_PENDING_ACTIVATION_FILENAME)
}

export function loftdUpdateNoticePath(userDataPath: string): string {
  return join(userDataPath, LOFTD_REMOTE_DIRNAME, LOFTD_UPDATE_NOTICE_FILENAME)
}

/** Parses the tarball's `VERSION` file; null means it is not one this build understands. */
export function parseLoftdServerTarballManifest(raw: string): LoftdServerTarballManifest | null {
  const fields = new Map<string, string>()
  for (const line of raw.split(/\r?\n/u)) {
    const match = /^(\S+)\s+(\S.*)$/u.exec(line.trim())
    if (match) {
      // A repeated key is ambiguous about which build this is.
      if (fields.has(match[1])) {
        return null
      }
      fields.set(match[1], match[2].trim())
    }
  }
  const appVersion = fields.get('orca')
  const loftdVersion = fields.get('orcad')
  const target = fields.get('target')
  const nodeVersion = fields.get('node')
  const runtime = fields.get('runtime')
  if (!appVersion || !loftdVersion || !target) {
    return null
  }
  if (runtime === undefined && nodeVersion) {
    return { runtime: 'node', appVersion, loftdVersion, target, nodeVersion }
  }
  return runtime === 'standalone-bun' && nodeVersion === undefined
    ? { runtime, appVersion, loftdVersion, target }
    : null
}

function parseRecord(raw: string): Map<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(raw)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? new Map(Object.entries(parsed))
      : null
  } catch {
    return null
  }
}

function text(fields: Map<string, unknown>, key: string, pattern = /\S/u): string | null {
  const value = fields.get(key)
  return typeof value === 'string' && pattern.test(value) ? value : null
}

export function parseLoftdPendingActivationIntent(
  raw: string
): LoftdPendingActivationIntent | null {
  const fields = parseRecord(raw)
  if (!fields || fields.get('schemaVersion') !== 1) {
    return null
  }
  const candidateVersion = text(fields, 'candidateVersion', /^\d+\.\d+\.\d+\+[a-f0-9]{12}$/u)
  const candidateAppVersion = text(fields, 'candidateAppVersion')
  const buildHash = text(fields, 'buildHash', /^[a-f0-9]{16}$/u)
  const fromVersion = text(fields, 'fromVersion')
  const requestedAt = text(fields, 'requestedAt')
  const incumbentPid = fields.get('incumbentPid')
  if (
    !candidateVersion ||
    !candidateAppVersion ||
    !buildHash ||
    !fromVersion ||
    !requestedAt ||
    typeof incumbentPid !== 'number' ||
    !Number.isSafeInteger(incumbentPid) ||
    incumbentPid <= 0
  ) {
    return null
  }
  return {
    schemaVersion: 1,
    candidateVersion,
    candidateAppVersion,
    buildHash,
    fromVersion,
    requestedAt,
    incumbentPid
  }
}

/** Set on a foreground server child whose supervisor holds its IPC channel: losing it stops the child. */
export const LOFT_SERVE_SUPERVISOR_IPC_ENV = 'AGENT_LOFT_SERVE_SUPERVISOR_IPC'
/** Names the cutover a candidate belongs to; it serves nothing until that cutover commits. */
export const LOFT_SERVE_CANDIDATE_TXN_ENV = 'AGENT_LOFT_SERVE_CANDIDATE_TXN'
export const LOFTD_SUPERVISOR_IPC_VERSION = '1'
const SUPERVISOR_MESSAGE_TYPE = 'loft:serve-supervisor'
type SupervisorMessageType =
  | typeof SUPERVISOR_MESSAGE_TYPE
  | typeof LEGACY_WIRE_SERVE_SUPERVISOR_MESSAGE
/** 1.8.0 supervisors still send the 1.7.x name: a candidate's version does not tell its generation. */
export const LOFTD_SUPERVISOR_SENT_MESSAGE_TYPE: SupervisorMessageType =
  LEGACY_WIRE_SERVE_SUPERVISOR_MESSAGE

/** What this build's preflight declares about itself as an update candidate. */
export const LOFTD_CANDIDATE_COMMIT_PROOF = {
  supervisorIpc: LOFTD_SUPERVISOR_IPC_VERSION,
  heldIngress: true
} as const

/** False for a build that would serve, or take agent work, before its cutover commits. */
export function loftdCandidateAwaitsCommit(
  proof: { supervisorIpc: string; heldIngress: boolean } | undefined
): boolean {
  return proof?.supervisorIpc === LOFTD_SUPERVISOR_IPC_VERSION && proof.heldIngress
}

/** What a bound candidate proves privately to its supervisor before any client can see it. */
export type LoftdCandidateBound = {
  pid: number
  runtimeId: string
  boundEndpoint: string | null
  health: LoftdHealth
}

/** `arm` lets the candidate take the profile, `bound` reports it, `commit` lets it serve. */
export type LoftdSupervisorMessage = { type: SupervisorMessageType; txn: string } & (
  | { kind: 'arm' | 'commit' }
  | { kind: 'bound'; bound: LoftdCandidateBound }
)

/** `type`: the name the peer used, so a candidate answers its supervisor in the supervisor's terms. */
export function loftdSupervisorMessage(
  txn: string,
  body: { kind: 'arm' | 'commit' } | { kind: 'bound'; bound: LoftdCandidateBound },
  type: SupervisorMessageType = LOFTD_SUPERVISOR_SENT_MESSAGE_TYPE
): LoftdSupervisorMessage {
  return { type, txn, ...body }
}

/** Null for anything not addressed to this cutover, so a stale or foreign message cannot advance it. */
export function parseLoftdSupervisorMessage(
  value: unknown,
  txn: string
): LoftdSupervisorMessage | null {
  if (typeof value !== 'object' || value === null) {
    return null
  }
  const fields = new Map<string, unknown>(Object.entries(value))
  const type = fields.get('type')
  if (
    (type !== SUPERVISOR_MESSAGE_TYPE && type !== LEGACY_WIRE_SERVE_SUPERVISOR_MESSAGE) ||
    fields.get('txn') !== txn
  ) {
    return null
  }
  const kind = fields.get('kind')
  if (kind === 'arm' || kind === 'commit') {
    return loftdSupervisorMessage(txn, { kind }, type)
  }
  const bound = fields.get('bound')
  if (kind !== 'bound' || typeof bound !== 'object' || bound === null) {
    return null
  }
  const {
    pid,
    runtimeId,
    boundEndpoint,
    health
  }: Partial<Record<keyof LoftdCandidateBound, unknown>> = bound
  if (
    typeof pid !== 'number' ||
    typeof runtimeId !== 'string' ||
    (boundEndpoint !== null && typeof boundEndpoint !== 'string') ||
    typeof health !== 'object' ||
    health === null
  ) {
    return null
  }
  return loftdSupervisorMessage(
    txn,
    {
      kind: 'bound',
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: evaluateOrcadActivation validates every health field it trusts before a commit.
      bound: { pid, runtimeId, boundEndpoint, health: health as LoftdHealth }
    },
    type
  )
}
