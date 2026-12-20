import { z } from 'zod'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { preflightProfileStateRuntime } from '../../persistence/profile-state/startup/profile-state-runtime-preflight'
import {
  ORCAD_RECORD_STARTUP_QUALIFICATION_ENV,
  LOFTD_STARTUP_PREFLIGHT_FLAG,
  LOFTD_PROFILE_PREFLIGHT_TIMEOUT_MS,
  parseLoftdProfilePreflight,
  loftdProfilePreflightResponseSchema,
  type LoftdPreflightRuntimeIdentity,
  type LoftdProfilePreflightResponse
} from '../../../shared/remote-runtime/loftd-distribution/loftd-profile-preflight'
import { readLoftdArtifactIdentity } from '../artifact-slots/loftd-artifact-identity'
import { ORCAD_EXIT_CONFIGURATION } from '../serve-startup/loftd-configuration-exit'
import {
  LOFTD_SERVER_ENTRY_FILENAME,
  LOFTD_VERSION_FILENAME
} from '../../../shared/remote-runtime/loftd-distribution/loftd-artifacts'
import { LOFTD_CANDIDATE_COMMIT_PROOF } from '../../../shared/remote-runtime/serve-supervisor/loftd-supervised-update-handoff'
import { LOFTD_NODE_RUNTIME_IDENTITY } from '../../../shared/remote-runtime/loftd-distribution/loftd-node-runtime-identity'
import { isBunCompiledExecutable } from '../../../shared/runtime/bun-compiled-executable'
import { deleteEnvKeys } from '../../../shared/runtime/install-sibling-require'
import { runProcess } from '@agent-loft/process-host'
import { preflightLoftdNativeRuntime } from '../native-runtime/loftd-runtime-native-preflight'
import { loftdCompileCacheEnv } from './loftd-compile-cache'
import {
  consumeLoftdStartupQualification,
  discardLoftdStartupQualification,
  isQualifiableLoftdSlot,
  loftdStartupQualificationKey,
  loftdStartupQualificationUnchangedBy,
  recordLoftdStartupQualification
} from './loftd-startup-qualification'
import {
  isRunningAsBundledLoftdRuntime,
  LoftdBundledRuntimeError,
  resolveBundledLoftdSlot
} from './loftd-bundled-runtime'
import { LEGACY_LOFTD_PROFILE_STATE_READY } from '../../../shared/legacy/orca-persisted-names'

let pendingQualification: { directory: string; key: string } | null = null
// The last marker write; recording fails open, so it never rejects.
let markerRecording: Promise<void> = Promise.resolve()

/** Qualify packaged startup before touching profile indexes, data-root locks or imports. */
export async function preflightBundledLoftdStartup(): Promise<boolean> {
  const directory = resolveBundledLoftdSlot()
  if (!isRunningAsBundledLoftdRuntime(directory)) {
    return false
  }
  const identity = await readInstalledVersion(directory)
  // Windows' child also proves the process identity table, which depends on host services.
  const key =
    process.platform === 'win32' || !(await isQualifiableLoftdSlot(directory))
      ? null
      : await loftdStartupQualificationKey(directory, identity).catch(() => null)
  if (key && (await consumeLoftdStartupQualification(directory, key))) {
    pendingQualification = { directory, key }
    return true
  }
  try {
    await runStartupPreflightChild(directory, identity)
  } catch (error) {
    if (key) {
      await discardLoftdStartupQualification(directory)
    }
    throw error
  }
  pendingQualification = key ? { directory, key } : null
  return false
}

/** node-pty failed to load at spawn: the next launch must re-probe and report why. */
export async function discardBundledLoftdStartupQualification(): Promise<void> {
  pendingQualification = null
  // A record still renaming its marker into place would recreate it after an earlier unlink.
  await markerRecording
  const directory = resolveBundledLoftdSlot()
  if (process.platform !== 'win32' && (await isQualifiableLoftdSlot(directory))) {
    await discardLoftdStartupQualification(directory)
  }
}

/** A launch whose node-pty probe did not pass must not let the next one skip either probe. */
export function forgetBundledLoftdStartupQualification(): void {
  pendingQualification = null
}

function currentLoftdPreflightRuntimeIdentity(): LoftdPreflightRuntimeIdentity {
  return isBunCompiledExecutable()
    ? { runtime: 'bun', runtimeVersion: process.versions.bun ?? process.versions.node }
    : LOFTD_NODE_RUNTIME_IDENTITY
}

async function runStartupPreflightChild(directory: string, identity: string): Promise<void> {
  const nonce = randomUUID()
  const compiled = isBunCompiledExecutable()
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    AGENT_LOFT_BACKGROUND_LAUNCH: '1',
    ORCA_BACKGROUND_LAUNCH: '1',
    ...loftdCompileCacheEnv(directory)
  }
  if (compiled) {
    deleteEnvKeys(env, ['BUN_BE_BUN', 'BUN_OPTIONS'])
  }
  // Keep disposable SQLite ownership and native state out of the serving process.
  const result = await runProcess({
    program: process.execPath,
    args: compiled
      ? [LOFTD_STARTUP_PREFLIGHT_FLAG, nonce]
      : [join(directory, LOFTD_SERVER_ENTRY_FILENAME), LOFTD_STARTUP_PREFLIGHT_FLAG, nonce],
    // Reuse the serving runtime code cache for this identical bundle.
    env,
    timeoutMs: LOFTD_PROFILE_PREFLIGHT_TIMEOUT_MS,
    maxOutputBytes: 64 * 1024,
    terminationBarrier: true
  })
  if (result.code !== 0 || result.timedOut || result.outputTruncated) {
    const Failure = result.code === ORCAD_EXIT_CONFIGURATION ? LoftdBundledRuntimeError : Error
    throw new Failure(`The bundled Agent Loft runtime failed readiness: ${result.stderr}`)
  }
  try {
    parseLoftdProfilePreflight(
      result.stdout,
      nonce,
      currentLoftdPreflightRuntimeIdentity(),
      identity
    )
  } catch (cause) {
    throw new LoftdBundledRuntimeError('The bundled runtime returned invalid readiness identity', {
      cause
    })
  }
}

/** Call once readiness is published: only a launch that got there lets the next one skip. */
export async function confirmBundledLoftdStartupQualified(): Promise<void> {
  const qualified = pendingQualification
  pendingQualification = null
  if (qualified) {
    markerRecording = recordLoftdStartupQualification(qualified.directory, qualified.key)
    await markerRecording
  }
}

export async function runLoftdProfilePreflight(
  nonce: string | undefined,
  options: { nativeFeatures?: boolean; servedUserDataPath?: string } = {}
): Promise<void> {
  const checkedNonce = z.string().uuid().parse(nonce)
  const directory = resolveBundledLoftdSlot()
  // Host Node rollback launchers do not serve the bundled slot.
  const bundled = isRunningAsBundledLoftdRuntime(directory)
  const fullCheck = async () => {
    let artifactVersion: string
    try {
      artifactVersion = await readLoftdArtifactIdentity(directory)
    } catch (cause) {
      throw new LoftdBundledRuntimeError(
        'The bundled Agent Loft artifacts are incomplete or altered',
        {
          cause
        }
      )
    }
    const result = await preflightProfileStateRuntime()
    if (bundled) {
      await preflightLoftdNativeRuntime(options)
    }
    return { artifactVersion, result }
  }
  // A stager asks the candidate itself to vouch for the slot it just fully checked.
  const installed =
    options.nativeFeatures === true &&
    process.env[ORCAD_RECORD_STARTUP_QUALIFICATION_ENV] === '1' &&
    process.platform !== 'win32' &&
    (await isQualifiableLoftdSlot(directory)) &&
    bundled
      ? await readInstalledVersion(directory)
      : null
  const { value, key } =
    installed === null
      ? { value: await fullCheck(), key: null }
      : await loftdStartupQualificationUnchangedBy(directory, installed, fullCheck)
  const { artifactVersion, result } = value
  const startupQualified = key !== null && artifactVersion === installed
  if (startupQualified) {
    await recordLoftdStartupQualification(directory, key)
  }
  const runtimeIdentity = isBunCompiledExecutable()
    ? { runtime: 'bun' as const, runtimeVersion: process.versions.bun ?? process.versions.node }
    : { runtime: 'node' as const, runtimeVersion: process.versions.node }
  const servedDaemonProbe =
    options.servedUserDataPath === undefined
      ? null
      : await readServedDaemonProbe(options.servedUserDataPath)
  const response: LoftdProfilePreflightResponse = {
    type: LEGACY_LOFTD_PROFILE_STATE_READY,
    nonce: checkedNonce,
    ...runtimeIdentity,
    artifactVersion,
    ...result,
    ...(servedDaemonProbe === null ? {} : servedDaemonProbe),
    candidateCommit: LOFTD_CANDIDATE_COMMIT_PROOF,
    ...(startupQualified ? { startupQualified } : {})
  }
  console.log(JSON.stringify(response))
}

/** The served data root, never this probe's own, decides which daemons a restart must reach. */
async function readServedDaemonProbe(servedUserDataPath: string): Promise<{
  liveDaemonProtocols: number[] | null
  daemonProtocol?: { protocolVersion: number; previousProtocolVersions: number[] }
}> {
  // A failed probe leaves the crossing unverifiable; it must not fail the candidate itself.
  try {
    // Import lazily: startup preflight loads this module and needs no daemon code.
    const [{ listLiveDaemonProtocols }, { daemonRuntimeDirFor }, protocol] = await Promise.all([
      import('../../daemon/launch/daemon-generation-liveness'),
      import('../../daemon/endpoint/publication/daemon-runtime-dir'),
      import('../../daemon/protocol/daemon-protocol-version')
    ])
    const daemonProtocol = {
      protocolVersion: protocol.PROTOCOL_VERSION,
      previousProtocolVersions: [...protocol.PREVIOUS_DAEMON_PROTOCOL_VERSIONS]
    }
    const liveDaemonProtocols = await listLiveDaemonProtocols(
      daemonRuntimeDirFor(servedUserDataPath),
      [protocol.PROTOCOL_VERSION, ...protocol.PREVIOUS_DAEMON_PROTOCOL_VERSIONS]
    ).catch(() => null)
    return { liveDaemonProtocols, daemonProtocol }
  } catch {
    return { liveDaemonProtocols: null }
  }
}

async function readInstalledVersion(directory: string): Promise<string> {
  try {
    return loftdProfilePreflightResponseSchema.shape.artifactVersion.parse(
      (await readFile(join(directory, LOFTD_VERSION_FILENAME), 'utf8')).trim()
    )
  } catch (cause) {
    throw new LoftdBundledRuntimeError(
      'The installed Agent Loft artifact version is missing or invalid',
      {
        cause
      }
    )
  }
}
