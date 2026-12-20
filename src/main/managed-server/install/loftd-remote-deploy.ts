/** Activate under a durable host fence/journal only after candidate readiness. Recover the incumbent only with safe profile state; retain changed state/snapshot for explicit recovery. */
import { logLoftdActivationOutcome } from '../activation/loftd-activation-outcome-log'
import { join } from 'node:path'
import type { LoftdHostTransport } from './loftd-host-transport'
import type { LoftdUpdateForce } from '../activation/loftd-update-plan'
import { ORCAD_INSTALL_MODEL } from './remote-install-model'
import { computeRemoteInstallDir, readLocalFullVersion } from './remote-versioned-install'
import { readLoftdActivationRecord } from '../activation/loftd-activation-record-store'
import type { LoftdActivationRecord } from '../activation/loftd-activation-record'
import type { LoftdActivationVerdict } from '../activation/loftd-activation-gate'
import type { LoftdTerminalCensus } from '../../../shared/remote-runtime/loftd-lifecycle/loftd-terminal-census'
import type { RemoteHostPlatform } from '../../ssh/remote-host/ssh-remote-platform'
import { installLoftdBundle } from './loftd-remote-install'
import type { InstallLockWait } from './remote-install-lock'
import { getAppEnvironment } from '../../../shared/app-lifecycle/app-environment'
import type { NodeRuntimeTarget } from '../../../shared/node-runtime/node-runtime-pin'
import { LOFTD_STARTUP_READINESS_TIMEOUT_MS } from '../../../shared/remote-runtime/loftd-distribution/loftd-profile-preflight'
import { materializeLoftdArtifact } from '../../loftd/artifact-slots/loftd-artifact-materializer'
import { readLoftdBundleTarget } from './loftd-deployment-target'
import { resolveLoftdRuntimeTarget } from '../lifecycle/loftd-runtime-target'
import {
  loftdNodeRuntimeInstallOptions,
  type NodeRuntimeDownloadBudget
} from './loftd-node-runtime-install-options'
import {
  loftdActivationFenceExists,
  resolveLoftdActivationReadinessTimeout,
  withLoftdActivationLock
} from '../activation/loftd-activation-lock'
import { activateInstalledLoftd } from '../activation/loftd-installed-activation'
import { loftdActivationFenceRefusal } from '../activation/loftd-activation-fence-hold'

export type LoftdDeployOptions = {
  conn: LoftdHostTransport
  host: RemoteHostPlatform
  remoteHome: string
  /** An already assembled bundle; otherwise materialize the packaged template for this host. */
  localLoftdDir?: string
  /** The bundle's runtime target; read from `localOrcadDir` or probed when absent. */
  target?: NodeRuntimeTarget
  /** Where the pinned runtime archive is cached; defaults beside the orcad artifact cache. */
  runtimeCacheRoot?: string
  nodePath: string
  userDataDir: string
  bindHost: string
  port: number
  /** Caller supplies a protocol-aware census; unanswered host evidence must never become zero live terminals. */
  census: LoftdTerminalCensus
  /** Bind census to its incumbent record; a changed locked record makes earlier counts unverifiable. */
  censusRecord?: LoftdActivationRecord
  /** WSL only: the record and fence this connect read moments ago; skips the same pre-upload reads. */
  preRead?: { record: LoftdActivationRecord; fenceOpen: boolean }
  /** WSL only: a same-version deploy skips its fence; the caller's wake re-checks under its own. */
  sameVersionFencedByCaller?: boolean
  /** Recount under fence just before stopping the same incumbent; uploads may outdate initial counts and failures stay unverifiable. */
  recountCensus: () => Promise<LoftdTerminalCensus>
  /** Best-effort reopen when incumbent keeps serving; admission also expires server-side. */
  releaseIncumbentAdmission: () => Promise<void>
  force?: LoftdUpdateForce
  /** The Orca app version activating, recorded so an older client never downgrades the host. */
  appVersion?: string
  /** Reapply version policy under lock because peer activation/stop may land during upload. */
  admitRecord?: (record: LoftdActivationRecord, candidateVersion: string) => string | null
  readinessTimeoutMs?: number
  /** WSL only; SSH hosts always re-hash the runtime (see `installOrcadBundle`). */
  recordedNodeRuntimeProbe?: boolean
  /** WSL only: bounded Node runtime downloads; SSH keeps the default timing. */
  nodeRuntimeDownload?: NodeRuntimeDownloadBudget
  /** WSL only: the host is a distro on this machine (see `installOrcadBundle`). */
  localWslHost?: boolean
  /** Another install holds this version's lock; lets the UI say what the connect waits for. */
  onInstallLockWait?: (wait: InstallLockWait | null) => void
  now?: () => Date
  sleep?: (ms: number) => Promise<void>
  signal?: AbortSignal
}

export type LoftdDeployResult =
  | { outcome: 'installed-and-activated'; fullVersion: string; verdict: LoftdActivationVerdict }
  | { outcome: 'already-active'; fullVersion: string }
  | {
      outcome: 'installed-not-activated'
      fullVersion: string
      code: string
      reason: string
      /** The candidate's own preflight or launch check failed; a deferral never sets this. */
      startCheckFailed?: true
      /** This deploy uploaded the slot rather than finding it already installed. */
      freshlyInstalled?: true
      /** Full force may pass this uncounted-census deferral once the candidate proves no daemon. */
      forceable?: true
    }

export async function deployLoftd(
  input: LoftdDeployOptions,
  retryClearedFence = true
): Promise<LoftdDeployResult> {
  const target =
    input.target ??
    (input.localLoftdDir
      ? readLoftdBundleTarget(input.localLoftdDir)
      : await resolveLoftdRuntimeTarget(input))
  const runtimeCacheRoot =
    input.runtimeCacheRoot ?? join(getAppEnvironment().getPath('userData'), 'orcad-artifacts')
  const options = {
    ...input,
    target,
    readinessTimeoutMs: resolveLoftdActivationReadinessTimeout(
      input.readinessTimeoutMs,
      LOFTD_STARTUP_READINESS_TIMEOUT_MS
    ),
    ...loftdNodeRuntimeInstallOptions(target, runtimeCacheRoot, input),
    localLoftdDir:
      input.localLoftdDir ?? (await materializeLoftdArtifact(target, { signal: input.signal }))
  }
  const fullVersion = readLocalFullVersion(options.localLoftdDir)
  const remoteDir = computeRemoteInstallDir(ORCAD_INSTALL_MODEL, options.remoteHome, fullVersion)
  const held = async (): Promise<LoftdDeployResult> => {
    const { cleared, ...refusal } = await loftdActivationFenceRefusal(options, 'update')
    // Retry one cleared abandoned fence; repeated abandonment must surface to the caller.
    if (cleared && retryClearedFence) {
      return deployLoftd(
        {
          ...input,
          preRead: undefined,
          sameVersionFencedByCaller: undefined,
          target,
          localLoftdDir: options.localLoftdDir
        },
        false
      )
    }
    return { outcome: 'installed-not-activated', fullVersion, ...refusal }
  }
  // Refuse before upload, then re-read both admission inputs under fence.
  const preUploadRecord = options.preRead?.record ?? (await readLoftdActivationRecord(options))
  const censusRecord = options.censusRecord ?? preUploadRecord
  // An unanswered probe only skips this shortcut; lock acquisition still arbitrates.
  if (
    !options.preRead?.fenceOpen &&
    (await loftdActivationFenceExists(options).catch(() => false))
  ) {
    return held()
  }

  const installed = await installLoftdBundle(options, fullVersion, remoteDir)
  if (options.sameVersionFencedByCaller && preUploadRecord.active === fullVersion) {
    return { outcome: 'already-active', fullVersion }
  }

  const result = await logLoftdActivationOutcome(
    `update to ${fullVersion}`,
    () =>
      withLoftdActivationLock(
        options,
        (lock) =>
          activateInstalledLoftd({ ...options, censusRecord }, fullVersion, remoteDir, lock),
        held
      ),
    ['installed-and-activated', 'already-active']
  )
  return installed === 'uploaded' && result.outcome === 'installed-not-activated'
    ? { ...result, freshlyInstalled: true }
    : result
}
