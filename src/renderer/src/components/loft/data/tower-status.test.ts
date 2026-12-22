import { describe, expect, it } from 'vitest'
import {
  mergeTowerStatuses,
  towerMemberStatus,
  towerSessionStatus,
  type TowerSessionEvidence
} from './tower-status'

type Card = NonNullable<TowerSessionEvidence['card']>

const card = (over: Partial<Card>): Card => ({
  bucket: 'idle',
  dotState: 'idle',
  unseen: false,
  ...over
})

const status = (c: Card | undefined, extra: Partial<TowerSessionEvidence> = {}): string =>
  towerSessionStatus({ card: c, launchOutcome: null, pendingInputOrApproval: false, ...extra })

describe('towerSessionStatus (spec §6)', () => {
  it('reads needs-input from the attention bucket, blocked or waiting alike', () => {
    expect(status(card({ bucket: 'attention', dotState: 'blocked' }))).toBe('needs-input')
    expect(status(card({ bucket: 'attention', dotState: 'waiting' }))).toBe('needs-input')
  })

  it('reads needs-input from pending input or approval and nothing else weaker', () => {
    expect(status(card({}), { pendingInputOrApproval: true })).toBe('needs-input')
    expect(status(undefined, { pendingInputOrApproval: true })).toBe('needs-input')
  })

  it('separates running from monitoring and an unconfirmed turn', () => {
    expect(status(card({ bucket: 'working', dotState: 'working' }))).toBe('running')
    expect(
      status(card({ bucket: 'working', dotState: 'working', workingMode: 'monitoring' }))
    ).toBe('waiting')
    expect(status(card({ bucket: 'done', dotState: 'done', verdict: 'unconfirmed' }))).toBe(
      'waiting'
    )
  })

  it('maps verdicts and completion', () => {
    expect(status(card({ bucket: 'done', dotState: 'done', verdict: 'failed' }))).toBe('failed')
    expect(status(card({ bucket: 'done', dotState: 'done', verdict: 'interrupted' }))).toBe(
      'cancelled'
    )
    expect(status(card({ bucket: 'done', dotState: 'done', unseen: true }))).toBe('completed')
    expect(status(card({ bucket: 'done', dotState: 'done', unseen: false }))).toBe('idle')
  })

  it('uses the launch outcome only when there is no card', () => {
    expect(status(undefined, { launchOutcome: 'not-started' })).toBe('failed')
    expect(status(undefined, { launchOutcome: 'unconfirmed' })).toBe('waiting')
    expect(status(card({}), { launchOutcome: 'not-started' })).toBe('idle')
  })

  it('is idle with no evidence', () => {
    expect(status(undefined)).toBe('idle')
  })
})

describe('mergeTowerStatuses and towerMemberStatus', () => {
  it('takes the highest priority among several sessions', () => {
    expect(mergeTowerStatuses(['running', 'needs-input', 'idle'])).toBe('needs-input')
    expect(mergeTowerStatuses(['completed', 'waiting'])).toBe('waiting')
    expect(mergeTowerStatuses(['cancelled', 'completed'])).toBe('completed')
    expect(mergeTowerStatuses([])).toBe('idle')
  })

  it('is offline only when the host is known offline', () => {
    const base = { sessionStatuses: ['running' as const], botItemWaiting: false }
    expect(towerMemberStatus({ ...base, hostOffline: true })).toBe('offline')
    expect(towerMemberStatus({ ...base, hostOffline: false })).toBe('running')
    expect(
      towerMemberStatus({ hostOffline: false, sessionStatuses: [], botItemWaiting: false })
    ).toBe('idle')
  })

  it('lets a waiting item show only while no session runs', () => {
    expect(
      towerMemberStatus({ hostOffline: false, sessionStatuses: [], botItemWaiting: true })
    ).toBe('waiting')
    expect(
      towerMemberStatus({ hostOffline: false, sessionStatuses: ['running'], botItemWaiting: true })
    ).toBe('running')
  })
})
