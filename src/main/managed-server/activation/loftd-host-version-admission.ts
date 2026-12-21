/** Reject activation over state a newer host build may already have migrated. */
import { compareAppVersions } from '../../../shared/app-lifecycle/identity/app-version'
import { PRODUCT_VERSION } from '../../../shared/loft-build'
import type { LoftdActivationRecord } from './loftd-activation-record'

/** Stamped into activation records and compared below. Agent Loft's release, not the engine
 *  version every build shares (1.7.x stamps that), so a 1.7.x desktop sees a newer host and keeps it. */
export const LOFTD_HOST_APP_VERSION = PRODUCT_VERSION

export type LoftdHostVersionRefusal = 'host-newer'

export function refuseLoftdHostDowngrade(
  record: LoftdActivationRecord,
  candidateVersion: string,
  appVersion: string
): LoftdHostVersionRefusal | null {
  // Restarting the stopped build cannot downgrade state.
  if (record.active === null && record.previous === candidateVersion) {
    return null
  }
  // Older Stop records omit app version; refuse only proven newer hosts or they would be stranded.
  if (!record.activeAppVersion) {
    return null
  }
  return compareAppVersions(record.activeAppVersion, appVersion) > 0 ? 'host-newer' : null
}
