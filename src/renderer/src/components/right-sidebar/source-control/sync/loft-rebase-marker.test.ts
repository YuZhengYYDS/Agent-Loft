import { describe, expect, it } from 'vitest'
import {
  loftRebaseMarkerFromResult,
  loftRebaseMarkerIsRetired,
  loftRebaseMarkerMatches,
  loftRebaseMarkerMatchesCollisionHead
} from './loft-rebase-marker'

describe('orcaRebaseMarkerIsRetired', () => {
  const marker = { branch: 'feature', upstreamOid: 'u1', state: 'done' as const }
  const noUpstreamOid = { hasUpstream: true, ahead: 0, behind: 0 }

  it('retires a done marker on a branch switch before the new upstream is known', () => {
    expect(loftRebaseMarkerIsRetired(marker, 'other', noUpstreamOid)).toBe(true)
    expect(loftRebaseMarkerIsRetired(marker, 'feature', noUpstreamOid)).toBe(false)
  })

  it('keeps a done marker through the paused rebase detached-HEAD reading Continue leaves behind', () => {
    expect(loftRebaseMarkerIsRetired(marker, '', noUpstreamOid)).toBe(false)
    expect(loftRebaseMarkerIsRetired(marker, '', undefined)).toBe(false)
  })

  it('retires an active marker on a detached HEAD, so it cannot match again on return', () => {
    expect(loftRebaseMarkerIsRetired({ ...marker, state: 'active' }, '', noUpstreamOid)).toBe(true)
  })
})

describe('orcaRebaseMarkerMatches', () => {
  const diverged = { hasUpstream: true, ahead: 3, behind: 3, upstreamOid: 'u1' }
  const active = { branch: 'feature', upstreamOid: 'u1', state: 'active' as const, behind: 3 }

  it('keeps matching new local commits on top of the rebase', () => {
    expect(loftRebaseMarkerMatches(active, 'feature', { ...diverged, ahead: 5 })).toBe(true)
  })

  // An external `git reset` at the same upstream tip changes how many upstream commits are missing,
  // and the remote may now hold real work: Pull must come back instead of a force push.
  it('retires once an external reset changes the behind count at the same upstream tip', () => {
    const reset = { ...diverged, ahead: 1, behind: 7 }
    expect(loftRebaseMarkerMatches(active, 'feature', reset)).toBe(false)
    expect(loftRebaseMarkerIsRetired(active, 'feature', reset)).toBe(true)
  })
})

describe('orcaRebaseMarkerMatchesCollisionHead', () => {
  const marker = loftRebaseMarkerFromResult('feature', {
    integratedUpstreamOid: 'u1',
    headOid: 'h1'
  })
  const matchingStatus = {
    hasUpstream: true,
    ahead: 2,
    behind: 2,
    upstreamOid: 'u1',
    headOid: 'h1',
    hasPatchIdCollision: true
  }

  it('matches only when branch, upstream, divergence, and resulting HEAD all match', () => {
    expect(loftRebaseMarkerMatchesCollisionHead(marker, 'feature', matchingStatus)).toBe(true)
    expect(loftRebaseMarkerMatchesCollisionHead(null, 'feature', matchingStatus)).toBe(false)
    expect(
      loftRebaseMarkerMatchesCollisionHead(
        loftRebaseMarkerFromResult('feature', { integratedUpstreamOid: 'u1' }),
        'feature',
        matchingStatus
      )
    ).toBe(false)
  })

  it('falls back when local or remote tips move, without retiring a done marker on stale readings', () => {
    const movedLocal = { ...matchingStatus, headOid: 'h2' }
    const movedRemote = { ...matchingStatus, upstreamOid: 'u2' }
    expect(loftRebaseMarkerMatchesCollisionHead(marker, 'feature', movedLocal)).toBe(false)
    expect(loftRebaseMarkerMatchesCollisionHead(marker, 'feature', movedRemote)).toBe(false)
    expect(
      loftRebaseMarkerMatchesCollisionHead(marker, 'feature', {
        ...matchingStatus,
        headOid: undefined
      })
    ).toBe(false)
    // Stale pre-refresh reading before HEAD updates does not retire a newly armed done marker.
    expect(marker).not.toBeNull()
    expect(loftRebaseMarkerIsRetired(marker!, 'feature', movedLocal)).toBe(false)
  })
})
