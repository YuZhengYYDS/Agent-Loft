/** Pair with an already-running foreign build before considering update; an unpaired first deploy cannot census its terminals. */
import type { ServeReadiness } from '../../server/serve-readiness'
import type { LoftdManagedDeferral } from '../../../shared/remote-runtime/loftd-lifecycle/loftd-managed-runtime'
import { loftdActivationFenceRefusal } from './loftd-activation-fence-hold'
import { LoftdActiveReadinessError, probeActiveLoftdReadiness } from './loftd-active-readiness'
import type { LoftdActivationRecord } from './loftd-activation-record'
import { readLoftdActivationRecord } from './loftd-activation-record-store'
import { wakeStoppedManagedLoftd } from '../lifecycle/loftd-managed-wake'
import { resolveLoftdSlotIdentity, type LoftdSlotOptions } from './loftd-recovery-slot'

export type LoftdRunningAdoption = {
  version: string
  readiness: ServeReadiness
  /** Reads the adopted slot's readiness again, e.g. after it rebinds its port. */
  reprobe: () => Promise<ServeReadiness>
}

/** No foreign activation returns null for normal deploy. A held peer fence defers: deploying without pairing would only fail census (#28833). */
export async function adoptRunningLoftdVersion(
  slot: LoftdSlotOptions,
  record: LoftdActivationRecord,
  localVersion: string,
  retryClearedFence = true
): Promise<LoftdRunningAdoption | LoftdManagedDeferral | null> {
  if (!record.active || record.active === localVersion) {
    return null
  }
  // Wake only on proven server exit; idle stops leave daemon terminals alive.
  const wake = await wakeStoppedManagedLoftd(slot)
  switch (wake.outcome) {
    // Another desktop stopped it meanwhile; the deploy's own gates decide.
    case 'not-activated':
      return null
    case 'fenced': {
      // E.g. another desktop starting it after a reboot; a later connect pairs with it.
      const { cleared, ...refusal } = await loftdActivationFenceRefusal(slot, 'server start')
      if (cleared && retryClearedFence) {
        return adoptRunningLoftdVersion(slot, record, localVersion, false)
      }
      return { outcome: 'deferred', candidateVersion: localVersion, ...refusal, forceable: false }
    }
    case 'unverifiable':
      throw new LoftdActiveReadinessError(
        'unverifiable',
        `Agent Loft ${record.active} runs this host's server, but its process state is unverifiable, ` +
          'so it was left as it is. Try connecting again.'
      )
    case 'recovery-refused':
      throw new Error(wake.reason)
    case 'serving':
    case 'started':
      break
  }
  // Re-read activation because wake follows peer changes to the current record.
  const active = (await readLoftdActivationRecord(slot)).active
  if (!active || active === localVersion) {
    return null
  }
  const identity = await resolveLoftdSlotIdentity(slot, active)
  const reprobe = () =>
    probeActiveLoftdReadiness(
      { ...slot, remoteInstallDir: identity.remoteDir },
      { buildHash: identity.buildHash, fullVersion: identity.version }
    )
  return { version: active, readiness: await reprobe(), reprobe }
}
