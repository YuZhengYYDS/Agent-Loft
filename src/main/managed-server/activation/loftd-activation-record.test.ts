import { describe, expect, it } from 'vitest'
import { LEGACY_PERSISTED_PROPERTY_KEYS } from '../../../shared/legacy/orca-persisted-names'
import {
  parseLoftdActivationRecord,
  serializeLoftdActivationRecord,
  withActivatedVersion,
  emptyLoftdActivationRecord
} from './loftd-activation-record'

describe('activation record previousBase across 1.7.x and 1.8.0', () => {
  it('reads the base a 1.7.x build recorded and writes it so a 1.7.x rollback still reads it', () => {
    const legacyKey = LEGACY_PERSISTED_PROPERTY_KEYS.loftdVersion
    const written171 = JSON.stringify({
      ...emptyLoftdActivationRecord(),
      active: 'v1',
      previousBase: { [legacyKey]: '1.7.1-abc', buildHash: 'hash' }
    })
    const read = parseLoftdActivationRecord(written171)
    expect(read.state === 'ok' && read.record.previousBase).toEqual({
      loftdVersion: '1.7.1-abc',
      buildHash: 'hash'
    })

    const next = withActivatedVersion(
      emptyLoftdActivationRecord(),
      'v2',
      null,
      new Date(0),
      undefined,
      { loftdVersion: '1.7.1-abc', buildHash: 'hash' }
    )
    const text = serializeLoftdActivationRecord(next)
    expect(JSON.parse(text).previousBase).toEqual({ [legacyKey]: '1.7.1-abc', buildHash: 'hash' })
    const reread = parseLoftdActivationRecord(text)
    expect(reread.state === 'ok' && reread.record).toEqual(next)
  })
})
