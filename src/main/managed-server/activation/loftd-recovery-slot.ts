/** Only positive host evidence proves slot exit. Unanswered probes stay unverifiable and never authorize starting a second slot. */
import type { ServeReadiness } from '../../server/serve-readiness'
import type { LoftdActivationExpectation } from './loftd-activation-gate'
import { isUnconfirmedSshCommandTermination } from '../../ssh/remote-exec/remote-exec-command'
import { loftdHostLayoutNames } from '../install/loftd-host-layout'
import { computeRemoteInstallDir } from '../install/remote-versioned-install'
import { remoteInstallVersionDirRegex } from '../install/remote-install-model'
import {
  joinRemotePath,
  remoteBasename,
  remoteDirname
} from '../../ssh/remote-host/ssh-remote-platform'
import { readRemoteLoftdBuildHash } from '../install/loftd-remote-build-hash'
import {
  launchLoftdSlotAndAwaitReadiness,
  LoftdActiveReadinessError,
  LoftdLaunchReadinessError,
  probeActiveLoftdReadiness
} from './loftd-active-readiness'
import {
  loftdLivenessProbeCommand,
  loftdLivenessProvenExited,
  parseLoftdLiveness,
  type LoftdLiveness
} from '../install/loftd-remote-launch'
import {
  parseLoftdStopOutcome,
  stopLoftdCommand,
  type LoftdStopOutcome
} from '../install/loftd-remote-process-control'
import {
  execLoftdRemote,
  type LoftdRemoteExecTarget
} from '../install/loftd-remote-runtime-control'
import { loftdActivationTransactionRoot } from './loftd-activation-transaction'
import { heldDataRootOwnerFromLoftdLog } from '../../../shared/remote-runtime/loftd-lifecycle/loftd-startup-failure'
import {
  initialLoftdActivationAdmissionCommand,
  parseInitialLoftdActivationAdmission,
  type LoftdInitialActivationAdmission
} from './loftd-initial-activation-admission'

export const ORCAD_SLOT_STOP_WAIT_SECONDS = 20

export type LoftdSlotOptions = LoftdRemoteExecTarget & {
  remoteHome: string
  /** Host Node for legacy slots only; a slot's own runtime marker wins. */
  nodePath: string
  userDataDir: string
  bindHost: string
  port: number
  readinessTimeoutMs?: number
  sleep?: (ms: number) => Promise<void>
}

export type LoftdSlotIdentity = { version: string; remoteDir: string; buildHash: string }

function expectation(identity: LoftdSlotIdentity): LoftdActivationExpectation {
  return { buildHash: identity.buildHash, fullVersion: identity.version }
}

export function loftdSlotDir(options: LoftdSlotOptions, version: string): string {
  return computeRemoteInstallDir(
    loftdHostLayoutNames(options.hostLayout).model,
    options.remoteHome,
    version
  )
}

/** Hash installed bytes so readiness must prove the same build. */
export async function resolveLoftdSlotIdentity(
  options: LoftdSlotOptions,
  version: string
): Promise<LoftdSlotIdentity> {
  const remoteDir = loftdSlotDir(options, version)
  return { version, remoteDir, buildHash: await readRemoteLoftdBuildHash(options, remoteDir) }
}

/** A 1.7.x slot restarted during a move off it watches its own install's fence, not the new root's. */
function slotActivationRoot(options: LoftdSlotOptions, slotDir: string): string {
  const legacy = loftdHostLayoutNames('legacy')
  return remoteInstallVersionDirRegex(legacy.model).test(remoteBasename(slotDir, options.host))
    ? joinRemotePath(
        options.host,
        remoteDirname(slotDir, options.host),
        legacy.activationTransactionDir
      )
    : loftdActivationTransactionRoot(options.host, options.remoteHome, options.hostLayout)
}

export async function launchLoftdSlot(
  options: LoftdSlotOptions,
  identity: LoftdSlotIdentity
): Promise<ServeReadiness> {
  try {
    return await launchLoftdSlotAndAwaitReadiness(
      options,
      {
        remoteInstallDir: identity.remoteDir,
        nodePath: options.nodePath,
        fullVersion: identity.version,
        userDataDir: options.userDataDir,
        bindHost: options.bindHost,
        port: options.port,
        // Every SSH launch is client-managed, so every one may idle out and be woken on connect.
        activationRoot: slotActivationRoot(options, identity.remoteDir)
      },
      expectation(identity)
    )
  } catch (error) {
    throw await withHeldDataRootCode(options, identity, error)
  }
}

/** Proves the slot serves, starting it only on proven exit. */
export async function ensureLoftdSlotServing(
  options: LoftdSlotOptions,
  identity: LoftdSlotIdentity
): Promise<ServeReadiness> {
  const liveness = parseLoftdLiveness(
    await execLoftdRemote(options, loftdLivenessProbeCommand(options.host, identity.remoteDir))
  )
  if (liveness === 'LIVE') {
    return probeActiveLoftdReadiness(
      { ...options, remoteInstallDir: identity.remoteDir },
      expectation(identity)
    )
  }
  if (!loftdLivenessProvenExited(liveness)) {
    throw new LoftdActiveReadinessError(
      'unverifiable',
      `orcad ${identity.version} process state is unverifiable.`
    )
  }
  return await launchLoftdSlot(options, identity)
}

/** loftd refused the data root to a live owner that still holds it, so retrying cannot succeed. Usually one this app didn't start; an orphan of ours is stopped the same way. */
async function withHeldDataRootCode(
  options: LoftdSlotOptions,
  identity: LoftdSlotIdentity,
  error: unknown
): Promise<unknown> {
  if (!(error instanceof LoftdLaunchReadinessError)) {
    return error
  }
  const owner = heldDataRootOwnerFromLoftdLog(error.message)
  if (!owner) {
    return error
  }
  try {
    // orcad.log is append-only, so the refusal may predate this launch; the owner it named must still be live
    // with the same start timestamp so a recycled decimal PID cannot be misattributed.
    const admission = await dataRootOwnerAdmission(options, identity.remoteDir)
    if (admission.decision !== 'defer' || admission.livePid !== owner.pid) {
      return error
    }
    if (owner.startedAt !== null && admission.liveStartedAt !== owner.startedAt) {
      return error
    }
    return new LoftdLaunchReadinessError(error.verdict, error.message, admission.code)
  } catch {
    return error
  }
}

/** `justLaunched` only for a slot this run started; otherwise the readiness PID must agree. */
export async function stopLoftdSlot(
  options: LoftdSlotOptions,
  remoteDir: string,
  justLaunched: boolean
): Promise<LoftdStopOutcome> {
  return parseLoftdStopOutcome(
    await execLoftdRemote(
      options,
      stopLoftdCommand(
        options.host,
        remoteDir,
        justLaunched
          ? { waitSeconds: ORCAD_SLOT_STOP_WAIT_SECONDS, justLaunched: true }
          : { waitSeconds: ORCAD_SLOT_STOP_WAIT_SECONDS, nodePath: options.nodePath }
      )
    )
  )
}

type LoftdSlotQuiescence = 'exited' | 'other-slot-serving'

/** Prove candidate exit before replacing state and rule out another running slot, unless it already serves. Missing PID files prove nothing: SSH may drop after nohup but before $! is recorded, so inspect data-root ownership. */
export async function quiesceInterruptedLoftdSlot(
  options: LoftdSlotOptions,
  /** `null` when nothing was launched, so only `otherSlot` needs ruling out. */
  version: string | null,
  otherSlot: LoftdSlotIdentity | null
): Promise<LoftdSlotQuiescence> {
  const remoteDir = version === null ? null : loftdSlotDir(options, version)
  const stopped =
    remoteDir === null ? 'already-exited' : await stopLoftdSlot(options, remoteDir, false)
  let exited = stopped === 'stopped' || stopped === 'already-exited'
  if ((stopped === 'unknown' || stopped === 'unconfirmed') && remoteDir !== null) {
    // No verified answer, e.g. the slot died before readiness; liveness decides.
    exited = loftdLivenessProvenExited(await slotLiveness(options, remoteDir))
  }
  if (otherSlot) {
    const other = await slotLiveness(options, otherSlot.remoteDir)
    if (other === 'LIVE' && (exited || stopped === 'no-pid')) {
      // The serving slot holds the instance lock, so a PID-less launch cannot own the state.
      await probeActiveLoftdReadiness(
        { ...options, remoteInstallDir: otherSlot.remoteDir },
        expectation(otherSlot)
      )
      return 'other-slot-serving'
    }
    if (!loftdLivenessProvenExited(other)) {
      throw new LoftdActiveReadinessError(
        'unverifiable',
        `orcad ${version ?? 'candidate'} (${stopped}) and ${otherSlot.version} (${other}) cannot both be ` +
          'ruled out as owners of the shared state; it was not replaced.'
      )
    }
  }
  if (!exited && stopped === 'no-pid' && remoteDir !== null) {
    exited = (await dataRootOwnerAdmission(options, remoteDir)).decision === 'proceed'
  }
  if (!exited) {
    throw new LoftdActiveReadinessError(
      'unverifiable',
      `orcad ${version ?? 'candidate'} could not be confirmed stopped (${stopped}); replacing its state would be unsafe.`
    )
  }
  return 'exited'
}

export async function dataRootOwnerAdmission(
  options: LoftdSlotOptions,
  remoteDir: string
): Promise<LoftdInitialActivationAdmission> {
  return parseInitialLoftdActivationAdmission(
    await execLoftdRemote(
      options,
      initialLoftdActivationAdmissionCommand(
        options.host,
        options.userDataDir,
        remoteDir,
        options.nodePath
      )
    )
  )
}

/** A dead `.orcad-pid` can name an older launcher's shell; the data-root owner records must be clear too. */
export async function slotProvenStopped(
  options: LoftdSlotOptions,
  remoteDir: string,
  /** Slots whose runtime may read the owner records when this slot's own runtime is what broke. */
  fallbackRuntimeDirs: readonly string[] = []
): Promise<boolean> {
  if (!loftdLivenessProvenExited(await slotLiveness(options, remoteDir))) {
    return false
  }
  for (const dir of [remoteDir, ...fallbackRuntimeDirs]) {
    const output = await execLoftdRemote(
      options,
      initialLoftdActivationAdmissionCommand(
        options.host,
        options.userDataDir,
        dir,
        options.nodePath
      )
    ).catch((error: unknown) => {
      // A runtime that exits non-zero answered nothing; a dropped SSH command proves nothing either way.
      if (isUnconfirmedSshCommandTermination(error)) {
        throw error
      }
      return ''
    })
    // Any runtime reads the same owner records; only a silent one (it could not start) tries the next.
    if (/^(CLEAR|LIVE |UNVERIFIABLE )/mu.test(output)) {
      return parseInitialLoftdActivationAdmission(output).decision === 'proceed'
    }
  }
  return false
}

export async function slotLiveness(
  options: LoftdSlotOptions,
  remoteDir: string
): Promise<LoftdLiveness> {
  return parseLoftdLiveness(
    await execLoftdRemote(options, loftdLivenessProbeCommand(options.host, remoteDir))
  )
}
