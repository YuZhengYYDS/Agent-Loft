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
  loftdMachineOwnershipUnresolvedMessage,
  parseLoftdMachineHomeProbe
} from '../host-state/loftd-machine-home'
import {
  loftdMachineClaimCommand,
  readLoftdMachineClaimAnswer
} from '../host-state/loftd-machine-claim-command'
import { execLoftdRemote, type LoftdRemoteExecTarget } from './loftd-remote-runtime-control'
import { readRemoteHomeCommand } from '../../ssh/remote-exec/ssh-remote-commands'
import { quotePosixShell } from '../../../shared/shell/launch/shell-argument-quoting'
import {
  isWindowsRemoteHost,
  joinRemotePath,
  normalizeRemoteHome,
  validateRemoteHome,
  type RemoteHostPlatform
} from '../../ssh/remote-host/ssh-remote-platform'
import { detectRemoteHostPlatform } from '../../ssh/remote-host/ssh-remote-platform-detection'
import { LoftdHostUnsupportedError } from '../../loftd/diagnostics/loftd-host-unavailable'
import { rememberSshHostPlatform } from '../../ssh/remote-host/ssh-host-platform-memo'
import { LEGACY_DOT_DIR } from '../../../shared/legacy/orca-persisted-names'

/** Default SSH generic retains compatibility with lifecycle consumers requiring SSH-only fields. */
export type LoftdRemoteContext<Target extends LoftdHostTarget = SshTarget> = {
  activationRecord: LoftdActivationRecord
  /** Select a compatible runtime when host glibc is below the default pin's floor. */
  serverTarget: NodeRuntimeTarget
  connection: LoftdHostTransport
  host: RemoteHostPlatform
  /** Login or machine-specific home for shared-home isolation; userDataDir must follow the same owner. */
  remoteHome: string
  target: Target
  userDataDir: string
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
  const { loftdHome: remoteHome, userDataDir } = await resolveLoftdMachineHome(
    remote,
    !isWslLoftdHostTarget(target),
    known.loginHome
  )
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

/** Resolve per-machine state for shared POSIX homes; Windows and WSL retain login-home placement. */
export async function resolveLoftdMachineHome(
  remote: LoftdRemoteExecTarget,
  keyByMachine: boolean,
  knownLoginHome?: string
): Promise<{ loginHome: string; loftdHome: string; userDataDir: string }> {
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
      userDataDir: joinRemotePath(host, loginHome, LEGACY_DOT_DIR)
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
  if (decision.kind === 'claim') {
    const won = readLoftdMachineClaimAnswer(
      await execLoftdRemote(remote, loftdMachineClaimCommand(host, loginHome, decision.machineKey))
    )
    if (won.state !== 'present') {
      throw new Error(won.message)
    }
    decision =
      won.machineKey === decision.machineKey
        ? { kind: 'login-home' }
        : { kind: 'machine-home', machineKey: decision.machineKey }
  }
  if (decision.kind === 'login-home') {
    return {
      loginHome,
      loftdHome: loginHome,
      userDataDir: joinRemotePath(host, loginHome, LEGACY_DOT_DIR)
    }
  }
  const loftdHome = loftdMachineHomeDir(host, loginHome, decision.machineKey)
  await execLoftdRemote(remote, `umask 077; mkdir -p ${quotePosixShell(loftdHome)}`)
  return {
    loginHome,
    loftdHome,
    userDataDir: loftdMachineDataRoot(host, loginHome, decision.machineKey)
  }
}
