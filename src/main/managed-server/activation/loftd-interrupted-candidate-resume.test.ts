import { describe, expect, it } from 'vitest'
import { emptyLoftdActivationRecord, withActivatedVersion } from './loftd-activation-record'
import { createLoftdActivationTransaction } from './loftd-activation-transaction-transitions'
import { resumedLoftdActivationRecord } from './loftd-interrupted-candidate-resume'

const OLD = '0.1.0+aa01'
const NEW = '0.2.0+bb01'

function snapshotCaptured(crossing: boolean) {
  const prepared = createLoftdActivationTransaction({
    transactionId: '22222222-2222-4222-8222-222222222222',
    candidateVersion: NEW,
    recordBefore: withActivatedVersion(emptyLoftdActivationRecord(), OLD, null, new Date(0)),
    snapshotDirName: 'pre-0.2.0-1',
    now: new Date(1000),
    ...(crossing
      ? {
          crossing: {
            legacyRemoteHome: '/home/u',
            legacyFenceToken: '11111111-1111-4111-8111-111111111111'
          }
        }
      : {})
  })
  return {
    ...prepared,
    phase: 'snapshot-captured' as const,
    snapshot: { ...prepared.snapshot, state: 'captured' as const }
  }
}

describe('a resumed candidate commit', () => {
  it('names no 1.7.x rollback target or snapshot after a move off 1.7.x', () => {
    expect(resumedLoftdActivationRecord(snapshotCaptured(true), new Date(2000))).toMatchObject({
      active: NEW,
      previous: null,
      snapshot: null
    })
    expect(resumedLoftdActivationRecord(snapshotCaptured(false), new Date(2000))).toMatchObject({
      active: NEW,
      previous: OLD,
      snapshot: { dirName: 'pre-0.2.0-1', readableByVersion: OLD }
    })
  })
})
