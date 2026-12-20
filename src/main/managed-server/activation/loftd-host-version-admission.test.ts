import { describe, expect, it } from 'vitest'
import { planManagedLoftdAutoUpdate } from '../lifecycle/loftd-managed-update-decision'
import { LOFTD_HOST_APP_VERSION } from './loftd-host-version-admission'
import { emptyLoftdActivationRecord, type LoftdActivationRecord } from './loftd-activation-record'

// What every 1.7.x Agent Loft desktop stamped and compares with: the shared engine version.
const LEGACY_STAMP = '1.4.312'

function hostActivatedAt(activeAppVersion: string): LoftdActivationRecord {
  return { ...emptyLoftdActivationRecord(), active: '0.1.0+aaaaaaaaaaaa', activeAppVersion }
}

function plan(record: LoftdActivationRecord, appVersion: string) {
  return planManagedLoftdAutoUpdate({
    record,
    candidateVersion: '0.1.0+bbbbbbbbbbbb',
    appVersion,
    failedBefore: false
  })
}

describe('managed host version ordering across Agent Loft releases', () => {
  it('upgrades old hosts, keeps newer hosts from older desktops, and updates same-release rebuilds', () => {
    expect(plan(hostActivatedAt(LEGACY_STAMP), LOFTD_HOST_APP_VERSION)).toEqual({
      action: 'update'
    })
    expect(plan(hostActivatedAt(LOFTD_HOST_APP_VERSION), LEGACY_STAMP)).toEqual({
      action: 'skip',
      reason: 'host-newer'
    })
    expect(plan(hostActivatedAt(LOFTD_HOST_APP_VERSION), LOFTD_HOST_APP_VERSION)).toEqual({
      action: 'update'
    })
  })
})
