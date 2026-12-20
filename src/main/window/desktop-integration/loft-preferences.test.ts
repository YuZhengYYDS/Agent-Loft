import { expect, it, vi } from 'vitest'
import { BUNDLE_ID } from '../../../shared/loft-build'
import { ensureMacPressAndHoldDefault, type PressAndHoldHost } from './macos-press-and-hold-default'

it('rechecks a migrated decision without ever writing the old domain or overriding a user', () => {
  const writeDomainPreference = vi.fn(() => true)
  const host: PressAndHoldHost = {
    platform: 'darwin',
    resolveBundleIdentifier: () => BUNDLE_ID,
    readRecord: () => ({
      version: 1,
      decision: 'applied',
      domain: 'com.stablyai.orca',
      decidedAt: ''
    }),
    writeRecord: vi.fn(),
    readDomainPreference: () => 'unset',
    writeDomainPreference,
    now: () => ''
  }
  expect(
    ensureMacPressAndHoldDefault({ ...host, resolveBundleIdentifier: () => 'com.stablyai.orca' })
  ).toBe('already-decided')
  expect(
    ensureMacPressAndHoldDefault({
      ...host,
      readRecord: () => null,
      resolveBundleIdentifier: () => 'com.stablyai.orca'
    })
  ).toBe('foreign-bundle')
  expect(ensureMacPressAndHoldDefault({ ...host, readDomainPreference: () => 'set' })).toBe(
    'kept-user-preference'
  )
  expect(ensureMacPressAndHoldDefault(host)).toBe('applied')
  expect(writeDomainPreference.mock.calls).toEqual([[BUNDLE_ID, false]])
})
