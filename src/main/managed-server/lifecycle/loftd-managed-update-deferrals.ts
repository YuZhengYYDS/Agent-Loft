import type { LoftdManagedDeferral } from '../../../shared/remote-runtime/loftd-lifecycle/loftd-managed-runtime'
import type { LoftdActivationRecord } from '../activation/loftd-activation-record'

type RecordedDeferral = LoftdManagedDeferral & { deferredAt: string }

/** Which activation a host is on: a version alone repeats when a host moves away and back. */
export type LoftdIncumbent = Pick<LoftdActivationRecord, 'active' | 'activatedAt'>

type StoredDeferral = RecordedDeferral & {
  /** The host's activation when the deferral was recorded. */
  incumbentAtDeferral: LoftdIncumbent
}

const deferrals = new Map<string, StoredDeferral>()

export function recordManagedLoftdUpdateDeferral(
  environmentId: string,
  deferral: LoftdManagedDeferral,
  incumbent: LoftdIncumbent,
  now = new Date()
): void {
  deferrals.set(environmentId, {
    ...deferral,
    deferredAt: now.toISOString(),
    incumbentAtDeferral: { active: incumbent.active, activatedAt: incumbent.activatedAt }
  })
}

export function clearManagedLoftdUpdateDeferral(environmentId: string): void {
  deferrals.delete(environmentId)
}

/** Forget a deferral once the host's activation moves, since it described a host state that is gone
 *  (builds of one release differ only by an unorderable content hash, #38400), or once its candidate
 *  is the build the host runs, since nothing is left to update. */
export function currentManagedLoftdUpdateDeferral(
  environmentId: string,
  incumbent: LoftdIncumbent
): RecordedDeferral | null {
  const stored = deferrals.get(environmentId)
  if (!stored) {
    return null
  }
  const { incumbentAtDeferral, ...deferral } = stored
  if (
    incumbent.active === deferral.candidateVersion ||
    incumbentAtDeferral.active !== incumbent.active ||
    incumbentAtDeferral.activatedAt !== incumbent.activatedAt
  ) {
    clearManagedLoftdUpdateDeferral(environmentId)
    return null
  }
  return deferral
}
