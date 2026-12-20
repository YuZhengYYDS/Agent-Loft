import type { NodeRuntimeTarget } from '../../../shared/node-runtime/node-runtime-pin'
import type { SshTarget } from '../../../shared/remote-runtime/ssh/ssh-types'
import type { LoftdActivationRecord } from '../activation/loftd-activation-record'
import { readLoftdActivationRecord } from '../activation/loftd-activation-record-store'
import { resolveLoftdRuntimeTarget } from '../lifecycle/loftd-runtime-target'
import { LINUX_LIBC_FIRST_PROBE } from '../../node-runtime/linux-libc-probe'
import { execCommand } from '../../ssh/remote-exec/remote-exec-command'
import { prepareWindowsLoftdHost } from '../host-state/loftd-windows-host-preparation'
import {
  isWslLoftdHostTarget,
  type LoftdHostTarget,
  type LoftdHostTransport
} from './loftd-host-transport'
import {
  decideLoftdMachineHome,
  loftdMachineDataRoot,
  loftdMachineHomeDir,
  loftdMachineHomeProbeCommand,
  parseLoftdMachineHomeProbe
} from '../host-state/loftd-machine-home'
import { loftdMachineOwnershipUnresolvedMessage } from '../host-state/loftd-machine-ownership-message'
import {
  loftdMachineClaimCommand,
  readLoftdMachineClaimAnswer
} from '../host-state/loftd-machine-claim-command'
import { execLoftdRemote, type LoftdRemoteExecTarget } from './loftd-remote-runtime-control'
import { readRemoteHomeCommand } from '../../ssh/remote-exec/ssh-remote-commands'
import { quotePosixShell } from '../../../shared/shell/launch/shell-argument-quoting'
import {
  isWindowsRemoteHost,
  normalizeRemoteHome,
  validateRemoteHome,
  type RemoteHostPlatform
} from '../../ssh/remote-host/ssh-remote-platform'
import { detectRemoteHostPlatform } from '../../ssh/remote-host/ssh-remote-platform-detection'
import { LoftdHostUnsupportedError } from '../../loftd/diagnostics/loftd-host-unavailable'
import { rememberSshHostPlatform } from '../../ssh/remote-host/ssh-host-platform-memo'
import { LEGACY_DOT_DIR, LEGACY_REMOTE_DIR } from '../../../shared/legacy/orca-persisted-names'
import type { LoftdHostLayout } from './loftd-host-layout'
import {
  isEmptyLoftdActivationRecord,
  legacyLoftdHostView,
  readLegacyLoftdInstall
} from '../activation/loftd-host-crossing'
import { readLoftdActivationTransaction } from '../activation/loftd-activation-transaction-store'
import { loftdActivationFenceExists } from '../activation/loftd-activation-lock'

/** Default SSH generic retains compatibility with lifecycle consumers requiring SSH-only fields. */
export type LoftdRemoteContext<Target extends LoftdHostTarget = SshTarget> = {
  activationRecord: LoftdActivationRecord
  /** Select a compatible runtime when host glibc is below the default pin's floor. */
  serverTarget: NodeRuntimeTarget
  connection: LoftdHostTransport
  host: RemoteHostPlatform
  /** Login or machine-specific home for shared-home isolation; userDataDir must follow the same owner. */
  remoteHome: string
  /** `legacy` while only a 1.7.x install exists: `remoteHome` is its home until a deploy moves it to `loftRemoteHome`. */
  hostLayout?: LoftdHostLayout
  loftRemoteHome?: string
  target: Target
  userDataDir: string
  /** The data root the server moves to once a legacy-layout deploy commits. */
  loftUserDataDir?: string
}

export async function resolveLoftdRemoteContext<Target extends LoftdHostTarget = SshTarget>(
  target: Target,
  connection: LoftdHostTransport,
  signal?: AbortSignal,
  detectedHost?: RemoteHostPlatform,
  /**
   * Facts the caller already read on this host. `loginHome` serves only login-home placement;
   * `firstLibcProbeOutput` answers the libc probe's first command, whose fallbacks still run.
   */
  known: {
    loginHome?: string
    firstLibcProbeOutput?: string
    /** Replaces the plain activation record read; WSL reads its connect snapshot here. */
    readActivationRecord?: (
      target: LoftdRemoteExecTarget & { remoteHome: string; userDataDir: string }
    ) => Promise<LoftdActivationRecord>
  } = {}
): Promise<LoftdRemoteContext<Target>> {
  const host = detectedHost ?? (await detectRemoteHostPlatform(connection, { signal }))
  if (!host) {
    throw new LoftdHostUnsupportedError(
      isWslLoftdHostTarget(target)
        ? 'Agent Loft’s server doesn’t support this WSL distro’s platform. Use an x64 or arm64 Linux distro.'
        : 'Agent Loft’s server doesn’t support this SSH host’s platform.'
    )
  }
  const remote = { conn: connection, host, signal }
  const {
    loftdHome: remoteHome,
    legacyLoftdHome,
    userDataDir,
    legacyUserDataDir
  } = await resolveLoftdMachineHome(remote, !isWslLoftdHostTarget(target), known.loginHome)
  let firstLibcProbeOutput = known.firstLibcProbeOutput
  const serverTarget = await resolveLoftdRuntimeTarget({
    conn: connection,
    host,
    signal,
    ...(firstLibcProbeOutput === undefined
      ? {}
      : {
          exec: async (command: string) => {
            if (command === LINUX_LIBC_FIRST_PROBE && firstLibcProbeOutput !== undefined) {
              const output = firstLibcProbeOutput
              firstLibcProbeOutput = undefined
              return output
            }
            // The fallbacks run exactly as the default exec would.
            return execCommand(connection, command, { signal })
          }
        })
  })
  if (!isWslLoftdHostTarget(target)) {
    rememberSshHostPlatform(target.id, host, serverTarget)
  }
  if (isWindowsRemoteHost(host)) {
    // Prepare pinned Node before even reading activation state on Windows.
    await prepareWindowsLoftdHost({
      conn: connection,
      host,
      remoteHome,
      serverTarget,
      signal
    })
  }
  const activationRecord = await (known.readActivationRecord ?? readLoftdActivationRecord)({
    ...remote,
    remoteHome,
    userDataDir
  })
  const legacy = isEmptyLoftdActivationRecord(activationRecord)
    ? await legacyLoftdInstallToMove(remote, remoteHome, legacyLoftdHome)
    : null
  if (legacy) {
    return {
      activationRecord: legacy,
      serverTarget,
      connection,
      host,
      remoteHome: legacyLoftdHome,
      hostLayout: 'legacy',
      loftRemoteHome: remoteHome,
      target,
      userDataDir: legacyUserDataDir,
      loftUserDataDir: userDataDir
    }
  }
  return {
    activationRecord,
    serverTarget,
    connection,
    host,
    remoteHome,
    target,
    userDataDir
  }
}

/**
 * A live 1.7.x record with no 1.8.0 one: work on that install until a deploy moves it.
 * A journal in the new root means a move already began; its recovery reads both roots.
 */
async function legacyLoftdInstallToMove(
  remote: LoftdRemoteExecTarget,
  remoteHome: string,
  legacyRemoteHome: string
): Promise<LoftdActivationRecord | null> {
  const loft = { ...remote, remoteHome }
  if (
    (await readLoftdActivationTransaction(loft).catch(() => 'unreadable')) !== null ||
    (await loftdActivationFenceExists(loft).catch(() => true))
  ) {
    return null
  }
  const old = await readLegacyLoftdInstall(legacyLoftdHostView(loft, legacyRemoteHome))
  if (old.state === 'unreadable') {
    throw new Error(`Cannot read this host's Agent Loft 1.7 install record: ${old.reason}`)
  }
  if (old.state !== 'live') {
    return null
  }
  if (isWindowsRemoteHost(remote.host)) {
    throw new Error(
      'Agent Loft 1.8 cannot move an Agent Loft 1.7 server install on a Windows host. ' +
        `Quit Agent Loft 1.7 on every computer that uses this host, delete the ${LEGACY_REMOTE_DIR} ` +
        `folder in its home folder, then reconnect. Your data in ${LEGACY_DOT_DIR} is kept.`
    )
  }
  return old.record
}

/** Resolve per-machine state for shared POSIX homes; Windows and WSL retain login-home placement. */
export async function resolveLoftdMachineHome(
  remote: LoftdRemoteExecTarget,
  keyByMachine: boolean,
  knownLoginHome?: string
): Promise<{
  loginHome: string
  loftdHome: string
  /** Where a 1.7.x install with the same placement lives. */
  legacyLoftdHome: string
  userDataDir: string
  legacyUserDataDir: string
}> {
  const { host } = remote
  if (!keyByMachine || isWindowsRemoteHost(host)) {
    const loginHome = normalizeRemoteHome(
      knownLoginHome ?? (await execLoftdRemote(remote, readRemoteHomeCommand(host))),
      host
    )
    if (!validateRemoteHome(loginHome, host)) {
      throw new Error(`Remote home is not a valid path: ${loginHome.slice(0, 100)}`)
    }
    return {
      loginHome,
      loftdHome: loginHome,
      legacyLoftdHome: loginHome,
      ...loginHomeDataRoots(host, loginHome)
    }
  }
  const probe = parseLoftdMachineHomeProbe(
    await execLoftdRemote(remote, loftdMachineHomeProbeCommand(host)),
    host
  )
  const { loginHome } = probe
  let decision = decideLoftdMachineHome(probe, host)
  if (decision.kind === 'unresolved') {
    throw new Error(
      loftdMachineOwnershipUnresolvedMessage(
        decision.machineKey,
        probe.identity?.hostname ?? null,
        decision.cause
      )
    )
  }
  // Carry a 1.7.x claim into the new root so the move off that install keeps this placement.
  const carried =
    decision.kind !== 'claim' &&
    probe.identity &&
    !probe.machineName &&
    probe.claimInLegacyRoot &&
    probe.claim.state === 'present'
      ? probe.claim.machineKey
      : null
  if (decision.kind === 'claim' || carried) {
    const claimed = carried ?? (decision.kind === 'claim' ? decision.machineKey : '')
    const won = readLoftdMachineClaimAnswer(
      await execLoftdRemote(remote, loftdMachineClaimCommand(host, loginHome, claimed))
    )
    if (won.state !== 'present') {
      throw new Error(won.message)
    }
    const own = probe.identity?.key ?? claimed
    decision =
      won.machineKey === own ? { kind: 'login-home' } : { kind: 'machine-home', machineKey: own }
  }
  if (decision.kind === 'login-home') {
    return {
      loginHome,
      loftdHome: loginHome,
      legacyLoftdHome: loginHome,
      ...loginHomeDataRoots(host, loginHome)
    }
  }
  const loftdHome = loftdMachineHomeDir(host, loginHome, decision.machineKey)
  await execLoftdRemote(remote, `umask 077; mkdir -p ${quotePosixShell(loftdHome)}`)
  return {
    loginHome,
    loftdHome,
    legacyLoftdHome: loftdMachineHomeDir(host, loginHome, decision.machineKey, 'legacy'),
    userDataDir: loftdMachineDataRoot(host, loginHome, decision.machineKey),
    legacyUserDataDir: loftdMachineDataRoot(host, loginHome, decision.machineKey, 'legacy')
  }
}

function loginHomeDataRoots(
  host: RemoteHostPlatform,
  loginHome: string
): { userDataDir: string; legacyUserDataDir: string } {
  return {
    userDataDir: loftdMachineDataRoot(host, loginHome, null),
    legacyUserDataDir: loftdMachineDataRoot(host, loginHome, null, 'legacy')
  }
}

/** Spread into exec targets built from a context so a 1.7.x install is read in its own layout. */
export function loftdContextLayout(
  context: Pick<
    LoftdRemoteContext<LoftdHostTarget>,
    'hostLayout' | 'loftRemoteHome' | 'loftUserDataDir'
  >
): { hostLayout?: 'legacy'; loftRemoteHome?: string; loftUserDataDir?: string } {
  return context.hostLayout === 'legacy'
    ? {
        hostLayout: 'legacy',
        loftRemoteHome: context.loftRemoteHome,
        loftUserDataDir: context.loftUserDataDir
      }
    : {}
}

/** After a deploy committed, the active install is in the new root even if this connect began on a 1.7.x one. */
export async function loftLoftdContext<C extends LoftdRemoteContext<LoftdHostTarget>>(
  context: C,
  signal?: AbortSignal
): Promise<C> {
  if (context.hostLayout !== 'legacy' || !context.loftRemoteHome) {
    return context
  }
  const { hostLayout: _layout, loftRemoteHome, loftUserDataDir, ...rest } = context
  const activationRecord = await readLoftdActivationRecord({
    conn: context.connection,
    host: context.host,
    remoteHome: loftRemoteHome,
    signal
  })
  return {
    ...rest,
    remoteHome: loftRemoteHome,
    userDataDir: loftUserDataDir ?? rest.userDataDir,
    activationRecord
  } as C
}
