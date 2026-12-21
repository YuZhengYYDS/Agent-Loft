// Loftd exit does not prove terminal exit: the terminal daemon can outlive the server.
import { loftdHostLayoutNames } from '../install/loftd-host-layout'
import type { ServeReadiness } from '../../server/serve-readiness'
import { readLoftdActivationRecord } from '../activation/loftd-activation-record-store'
import { randomUUID } from 'node:crypto'
import {
  loftdActivationFenceExists,
  releaseLoftdActivationFence,
  withLoftdActivationLock
} from '../activation/loftd-activation-lock'
import { loftdLivenessProvenExited } from '../install/loftd-remote-launch'
import { readBoundedLoftdRemoteRecord } from '../install/loftd-remote-record-file'
import { loftdActivationFenceLockDir } from '../activation/loftd-activation-transaction'
import { joinRemotePath } from '../../ssh/remote-host/ssh-remote-platform'

import { readLoftdActivationTransaction } from '../activation/loftd-activation-transaction-store'
import { prunePendingCrossingSnapshots } from '../activation/loftd-crossing-snapshot-prune'
import {
  LOFTD_RECOVERY_UNVERIFIABLE_CODE,
  recoverInterruptedLoftdActivation
} from '../activation/loftd-activation-recovery'
import {
  ensureLoftdSlotServing,
  loftdSlotDir,
  resolveLoftdSlotIdentity,
  slotLiveness,
  type LoftdSlotOptions
} from '../activation/loftd-recovery-slot'

/** Ready on the new root: drops a committed move's snapshot that an earlier failed restart kept. */
async function serveAndPruneCrossing(
  options: LoftdSlotOptions,
  identity: Awaited<ReturnType<typeof resolveLoftdSlotIdentity>>
): Promise<ServeReadiness> {
  const readiness = await ensureLoftdSlotServing(options, identity)
  await prunePendingCrossingSnapshots(options)
  return readiness
}

type LoftdManagedWake =
  | { outcome: 'serving' | 'not-activated' | 'unverifiable' }
  /** A recovery launch that failed is still a failed run. */
  | { outcome: 'fenced'; launchFailure?: Error }
  | { outcome: 'started'; readiness: ServeReadiness }
  | { outcome: 'recovery-refused'; reason: string; launchFailure?: Error }

/** Proven stopped, but the caller's gate refused a new launch; only gated wakes can see it. */
type LoftdManagedGatedWake = LoftdManagedWake | { outcome: 'launch-refused' }

/** Start only proven-stopped active slots; leave live or unverifiable processes alone. */
export function wakeStoppedManagedLoftd(
  options: LoftdSlotOptions,
  onStarting?: () => void
): Promise<LoftdManagedWake>
/** `mayLaunch` is checked under the fence, at the launch decision itself. */
export function wakeStoppedManagedLoftd(
  options: LoftdSlotOptions,
  onStarting: (() => void) | undefined,
  mayLaunch: () => boolean
): Promise<LoftdManagedGatedWake>
export function wakeStoppedManagedLoftd(
  options: LoftdSlotOptions,
  onStarting: () => void = () => {},
  mayLaunch: () => boolean = () => true
): Promise<LoftdManagedGatedWake> {
  return serializedWake(options, (host) => wakeAfterPrior(options, host, onStarting, mayLaunch))
}

/**
 * WSL's same-version connect: one fence both confirms `expectActive` is still the active slot
 * and starts it if proven stopped. 'replan' means another version is active now; 'fenced' that
 * the fence was busy. Either way the caller takes the full deploy and wake.
 */
export function wakeExpectedLoftdUnderOneFence(
  options: LoftdSlotOptions,
  expectActive: string
): Promise<LoftdManagedWake | { outcome: 'replan' }> {
  return serializedWake(options, async (host) => {
    // An earlier wake's dropped fence is reclaimed only by the full wake, which knows its token.
    if (interruptedWakes.has(host)) {
      return { outcome: 'fenced' }
    }
    // Record ownership before acquisition, as the wake does: a dropped reply leaves a fence only it can reclaim.
    const token = randomUUID()
    interruptedWakes.set(host, token)
    const result = await withLoftdActivationLock(
      options,
      async (): Promise<LoftdManagedWake | { outcome: 'replan' }> => {
        if ((await readLoftdActivationRecord(options)).active !== expectActive) {
          return { outcome: 'replan' }
        }
        const liveness = await slotLiveness(options, loftdSlotDir(options, expectActive))
        if (!loftdLivenessProvenExited(liveness)) {
          return { outcome: liveness === 'LIVE' ? 'serving' : 'unverifiable' }
        }
        const identity = await resolveLoftdSlotIdentity(options, expectActive)
        return { outcome: 'started', readiness: await serveAndPruneCrossing(options, identity) }
      },
      (): LoftdManagedWake => ({ outcome: 'fenced' }),
      token
    )
    if (interruptedWakes.get(host) === token) {
      interruptedWakes.delete(host)
    }
    return result
  })
}

function serializedWake<T>(
  options: LoftdSlotOptions,
  run: (host: string) => Promise<T>
): Promise<T> {
  const host = wakeHostKey(options)
  // Serialize per host before remote work so reconnect cannot race an earlier wake's unexplained fence.
  const prior = runningWakes.get(host)
  const wake = (async (): Promise<T> => {
    await prior?.catch(() => {})
    return run(host)
  })()
  runningWakes.set(host, wake)
  void wake
    .catch(() => {})
    .finally(() => {
      if (runningWakes.get(host) === wake) {
        runningWakes.delete(host)
      }
    })
  return wake
}

async function wakeAfterPrior(
  options: LoftdSlotOptions,
  host: string,
  onStarting: () => void,
  mayLaunch: () => boolean
): Promise<LoftdManagedGatedWake> {
  const before = await readLoftdActivationRecord(options)
  if (!before.active) {
    return (
      (await recoverAbandonedCrossing(options, onStarting, mayLaunch)) ?? {
        outcome: 'not-activated'
      }
    )
  }
  const liveness = await slotLiveness(options, loftdSlotDir(options, before.active))
  if (!loftdLivenessProvenExited(liveness)) {
    await forgetSettledInterruptedWake(options, host, liveness === 'LIVE')
    return { outcome: liveness === 'LIVE' ? 'serving' : 'unverifiable' }
  }
  if (!(await loftdActivationFenceExists(options))) {
    interruptedWakes.delete(host)
  } else if (!(await releaseOwnInterruptedWakeFence(options, host))) {
    // Recovery can relaunch the slot, so a refused launch skips it too.
    if (!mayLaunch()) {
      return { outcome: 'launch-refused' }
    }
    const recovered = await recoverAbandonedFence(options, onStarting)
    if (recovered) {
      return recovered
    }
  }
  // Record ownership before acquisition: dropped replies can leave fences only this token can reclaim.
  const token = randomUUID()
  interruptedWakes.set(host, token)
  const result = await withLoftdActivationLock(
    options,
    async (): Promise<LoftdManagedGatedWake> => {
      // Other clients may change the active slot; reread under the fence.
      const active = (await readLoftdActivationRecord(options)).active
      if (!active) {
        return { outcome: 'not-activated' }
      }
      if (!mayLaunch()) {
        return { outcome: 'launch-refused' }
      }
      const identity = await resolveLoftdSlotIdentity(options, active)
      onStarting()
      return { outcome: 'started', readiness: await serveAndPruneCrossing(options, identity) }
    },
    (): LoftdManagedWake => ({ outcome: 'fenced' }),
    token
  )
  if (interruptedWakes.get(host) === token) {
    interruptedWakes.delete(host)
  }
  return result
}

/** A move's new record stays empty until its commit, so only recovery can bring the 1.7.x server back. */
async function recoverAbandonedCrossing(
  options: LoftdSlotOptions,
  onStarting: () => void,
  mayLaunch: () => boolean
): Promise<LoftdManagedGatedWake | null> {
  const journal = await readLoftdActivationTransaction(options).catch(() => null)
  if (journal?.operation !== 'activate' || !journal.crossing) {
    return null
  }
  return mayLaunch() ? recoverAbandonedFence(options, onStarting) : { outcome: 'launch-refused' }
}

/** Recover abandoned journals under stale, previous-boot or proven-exited fences; busy runs retain ownership. */
async function recoverAbandonedFence(
  options: LoftdSlotOptions,
  onStarting: () => void
): Promise<LoftdManagedWake | null> {
  const recovery = await recoverInterruptedLoftdActivation(options)
  switch (recovery.outcome) {
    case 'none':
      return null
    case 'pending':
      return { outcome: 'fenced' }
    case 'refused': {
      // A failed launch inside recovery is still a failed run.
      const failure = recovery.launchFailure ? { launchFailure: recovery.launchFailure } : {}
      // Retry unverifiable recovery at the next fence check, as with a busy owner.
      return recovery.code === LOFTD_RECOVERY_UNVERIFIABLE_CODE
        ? { outcome: 'fenced', ...failure }
        : { outcome: 'recovery-refused', reason: recovery.reason, ...failure }
    }
    case 'recovered':
      if (!recovery.readiness) {
        return { outcome: 'not-activated' }
      }
      onStarting()
      return { outcome: 'started', readiness: recovery.readiness }
  }
}

const runningWakes = new Map<string, Promise<unknown>>()

const interruptedWakes = new Map<string, string>()

function wakeOwnerPath(options: LoftdSlotOptions): string {
  return joinRemotePath(
    options.host,
    loftdActivationFenceLockDir(options.host, options.remoteHome, options.hostLayout),
    loftdHostLayoutNames(options.hostLayout).fenceOwner
  )
}

function wakeHostKey(options: LoftdSlotOptions): string {
  return `${options.conn.getTarget().id}\0${options.remoteHome}`
}

/**
 * A serving slot skips the fence branch that clears an interrupted wake's token, which would
 * keep the one-fence wake off until restart. Forget it once its fence is gone or another owner's;
 * an unanswered probe proves neither, so the token stays. A fence still ours whose dropped launch
 * did start the slot (proven LIVE, no journal) is released, or deploys would wait for it to age out.
 */
async function forgetSettledInterruptedWake(
  options: LoftdSlotOptions,
  host: string,
  slotLive: boolean
): Promise<void> {
  const token = interruptedWakes.get(host)
  if (!token) {
    return
  }
  try {
    const owner = (await loftdActivationFenceExists(options))
      ? await readBoundedLoftdRemoteRecord(options, wakeOwnerPath(options), 64)
      : null
    const ours = owner?.state === 'present' && owner.raw.trim() === token
    if (ours && slotLive && !(await readLoftdActivationTransaction(options))) {
      // The release command re-proves the owner token on the host before removing anything.
      await releaseLoftdActivationFence(options, token)
    } else if (ours || owner?.state === 'absent') {
      return
    }
    if (interruptedWakes.get(host) === token) {
      interruptedWakes.delete(host)
    }
  } catch {
    // Unverifiable: keep the token for the next wake.
  }
}

/** Reclaim only this client's journal-free interrupted fence after proving slot exit. */
async function releaseOwnInterruptedWakeFence(
  options: LoftdSlotOptions,
  host: string
): Promise<boolean> {
  const token = interruptedWakes.get(host)
  if (!token || (await readLoftdActivationTransaction(options))) {
    return false
  }
  // A new owner may not have written its token yet; absence cannot prove this fence ours.
  const owner = await readBoundedLoftdRemoteRecord(options, wakeOwnerPath(options), 64)
  if (owner.state !== 'present' || owner.raw.trim() !== token) {
    interruptedWakes.delete(host)
    return false
  }
  await releaseLoftdActivationFence(options, token)
  interruptedWakes.delete(host)
  return true
}
