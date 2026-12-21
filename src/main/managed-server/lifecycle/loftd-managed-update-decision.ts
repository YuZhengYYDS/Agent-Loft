import {
  compareAppVersions,
  isValidAppVersion
} from '../../../shared/app-lifecycle/identity/app-version'
import type { LoftdManagedPastLiveTerminals } from '../../../shared/remote-runtime/loftd-lifecycle/loftd-managed-runtime'
import type { LoftdActivationRecord } from '../activation/loftd-activation-record'
import type { LoftdUpdateForce } from '../activation/loftd-update-plan'
import {
  refuseLoftdHostDowngrade,
  type LoftdHostVersionRefusal
} from '../activation/loftd-host-version-admission'

export type ManagedLoftdAutoUpdateSkip =
  | 'current'
  | 'no-template'
  | 'rolled-back'
  | 'failed-before'
  | 'migrating'
  | LoftdHostVersionRefusal

/** Connect honors all skips; Update retries local failures/rollbacks; Force also lifts version skips. */
export type LoftdUpdateIntent = 'connect' | 'update' | 'force'

export type ManagedLoftdAutoUpdatePlan =
  | { action: 'update' }
  | { action: 'skip'; reason: ManagedLoftdAutoUpdateSkip }

export function planManagedLoftdAutoUpdate(input: {
  record: LoftdActivationRecord
  candidateVersion: string | null
  appVersion: string
  failedBefore: boolean
}): ManagedLoftdAutoUpdatePlan {
  const { record, candidateVersion } = input
  if (!candidateVersion) {
    return { action: 'skip', reason: 'no-template' }
  }
  if (record.active === candidateVersion) {
    return { action: 'skip', reason: 'current' }
  }
  if (record.rolledBackFrom === candidateVersion) {
    return { action: 'skip', reason: 'rolled-back' }
  }
  const refusal = refuseLoftdHostDowngrade(record, candidateVersion, input.appVersion)
  if (refusal) {
    return { action: 'skip', reason: refusal }
  }
  // A stopped host has no serving fallback; retry even after a prior failed attempt.
  if (record.active === null && record.previous !== null) {
    return { action: 'update' }
  }
  return input.failedBefore ? { action: 'skip', reason: 'failed-before' } : { action: 'update' }
}

export function planLoftdUpdateForIntent(
  intent: LoftdUpdateIntent,
  input: Parameters<typeof planManagedLoftdAutoUpdate>[0]
): ManagedLoftdAutoUpdatePlan {
  if (intent === 'force') {
    return { action: 'update' }
  }
  if (intent === 'connect') {
    return planManagedLoftdAutoUpdate(input)
  }
  const { rolledBackFrom: _retried, ...record } = input.record
  return planManagedLoftdAutoUpdate({ ...input, record, failedBefore: false })
}

/** Full force over an uncounted census ends terminals loftd runs itself, so it needs a confirmation, never a bare force. */
export function managedLoftdUpdateForce(input: {
  force?: boolean
  pastLiveTerminals?: LoftdManagedPastLiveTerminals
  /** The caller confirmed terminals loftd runs itself end, as CLI `--force --yes` does. */
  endInProcessTerminals?: boolean
}): LoftdUpdateForce | undefined {
  if (input.pastLiveTerminals) {
    return input.pastLiveTerminals.uncounted ? true : 'live-terminals'
  }
  if (!input.force) {
    return input.force
  }
  return input.endInProcessTerminals === true ? true : 'live-terminals'
}

export function admitLoftdRecordForIntent(
  intent: LoftdUpdateIntent,
  appVersion: string
): (record: LoftdActivationRecord, candidateVersion: string) => string | null {
  return (record, candidateVersion) =>
    loftdUpdateSkipRefusal(
      planLoftdUpdateForIntent(intent, {
        record,
        candidateVersion,
        appVersion,
        failedBefore: false
      }),
      record,
      candidateVersion,
      appVersion
    )
}

export function loftdUpdateSkipRefusal(
  plan: ManagedLoftdAutoUpdatePlan,
  record: LoftdActivationRecord,
  candidateVersion: string,
  appVersion: string
): string | null {
  if (plan.action !== 'skip' || plan.reason === 'current') {
    return null
  }
  return plan.reason === 'rolled-back'
    ? `This host's server rolled back from ${candidateVersion}, so a connect does not activate ` +
        'it again; choose Update or Force to retry it.'
    : `This host's server last used runtime ${record.activeAppVersion}, newer than the ` +
        `bundled runtime (${appVersion}). Update Agent Loft to start it.`
}

/** Content hashes cannot order updates: compare Agent Loft versions, or for legacy hosts offer only this desktop's previously deferred build. */
export function availableManagedLoftdUpdate(input: {
  record: LoftdActivationRecord
  candidateVersion: string | null
  appVersion: string
  /** The build this desktop's last Update or connect deferred on this host. */
  deferredCandidateVersion: string | null
}): string | null {
  const { record, candidateVersion, appVersion } = input
  const hostAppVersion = record.activeAppVersion
  if (!candidateVersion || record.active === null || !isValidAppVersion(appVersion)) {
    return null
  }
  const ordered = hostAppVersion
    ? isValidAppVersion(hostAppVersion) && compareAppVersions(appVersion, hostAppVersion) >= 0
    : input.deferredCandidateVersion === candidateVersion
  if (!ordered) {
    return null
  }
  // Connect rules: a build the user rolled back from is not advertised again.
  const plan = planManagedLoftdAutoUpdate({
    record,
    candidateVersion,
    appVersion,
    failedBefore: false
  })
  return plan.action === 'update' ? candidateVersion : null
}

/** Update anyway was confirmed over one incumbent build; a build activated since then voids it. */
export function admitConfirmedIncumbent(
  admit: (record: LoftdActivationRecord, candidateVersion: string) => string | null,
  incumbentVersion: string | null
): (record: LoftdActivationRecord, candidateVersion: string) => string | null {
  return (record, candidateVersion) =>
    record.active !== incumbentVersion
      ? "This host's server changed since the update was confirmed. Review it and update again."
      : admit(record, candidateVersion)
}
