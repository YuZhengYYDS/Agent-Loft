/**
 * A same-version WSL connect takes one activation fence instead of two: the deploy confirms the
 * slot is installed and skips its own fence, then the wake's fence re-reads the record and starts
 * the slot if it stopped. A fence the snapshot saw held, another version active by then, or a busy
 * fence all run the full deploy and wake, as before.
 */
import type { LoftdActivationRecord } from '../../managed-server/activation/loftd-activation-record'
import { wakeExpectedLoftdUnderOneFence } from '../../managed-server/lifecycle/loftd-managed-wake'
import type {
  LoftdDeployOptions,
  LoftdDeployResult
} from '../../managed-server/install/loftd-remote-deploy'
import type { LoftdSlotOptions } from '../../managed-server/activation/loftd-recovery-slot'

type DeployExtra = Pick<LoftdDeployOptions, 'preRead' | 'sameVersionFencedByCaller'>

export async function deployWslLoftdWithOneFence(
  slot: LoftdSlotOptions,
  deploy: (extra: DeployExtra) => Promise<LoftdDeployResult>,
  hinted: { preRead?: { record: LoftdActivationRecord; fenceOpen: boolean } }
): Promise<{ deployed: LoftdDeployResult; woken: boolean }> {
  if (!hinted.preRead?.fenceOpen) {
    return { deployed: await deploy(hinted), woken: false }
  }
  const first = await deploy({ ...hinted, sameVersionFencedByCaller: true })
  if (first.outcome !== 'already-active') {
    return { deployed: first, woken: false }
  }
  const wake = await wakeExpectedLoftdUnderOneFence(slot, first.fullVersion)
  if (wake.outcome === 'replan' || wake.outcome === 'fenced') {
    // The host moved since the snapshot, so this deploy takes no hints.
    return { deployed: await deploy({}), woken: false }
  }
  if (wake.outcome === 'recovery-refused') {
    throw new Error(wake.reason)
  }
  return { deployed: first, woken: true }
}
