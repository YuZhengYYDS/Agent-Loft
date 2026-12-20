import { evaluateLoftdActivation, type LoftdActivationVerdict } from './loftd-activation-gate'
import { loftdActivationTransactionRoot } from './loftd-activation-transaction'
import type { LoftdReadinessParse } from '../install/loftd-remote-launch'
import {
  launchLoftdAndAwaitReadiness,
  type LoftdRemoteExecTarget
} from '../install/loftd-remote-runtime-control'
import { isUnconfirmedSshCommandTermination } from '../../ssh/remote-exec/remote-exec-command'

type CandidateLaunchTarget = Parameters<typeof launchLoftdAndAwaitReadiness>[0] &
  LoftdRemoteExecTarget & {
    remoteHome: string
    nodePath: string
    userDataDir: string
    bindHost: string
    port: number
  }

/** Rethrow unconfirmed SSH cleanup: it provides no candidate evidence and must never mean rejection. */
export async function launchAndJudgeLoftdSlot(
  options: CandidateLaunchTarget,
  slot: { remoteInstallDir: string; fullVersion: string; buildHash: string }
): Promise<{ verdict: LoftdActivationVerdict; launchError: unknown }> {
  let parsed: LoftdReadinessParse | null = null
  let launchError: unknown
  try {
    parsed = await launchLoftdAndAwaitReadiness(options, {
      remoteInstallDir: slot.remoteInstallDir,
      nodePath: options.nodePath,
      fullVersion: slot.fullVersion,
      userDataDir: options.userDataDir,
      bindHost: options.bindHost,
      port: options.port,
      activationRoot: loftdActivationTransactionRoot(
        options.host,
        options.remoteHome,
        options.hostLayout
      )
    })
  } catch (error) {
    if (isUnconfirmedSshCommandTermination(error)) {
      throw error
    }
    launchError = error
  }
  const verdict = evaluateLoftdActivation(parsed?.state === 'ready' ? parsed.readiness : null, {
    buildHash: slot.buildHash,
    fullVersion: slot.fullVersion
  })
  return { verdict, launchError }
}
