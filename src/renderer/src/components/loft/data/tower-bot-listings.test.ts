import { describe, expect, it } from 'vitest'
import type { Bot } from '../../../../../shared/bot-types'
import { towerBotHostSettled, towerBotListing, type TowerBotHost } from './tower-bot-listings'

// oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the listing reads only id, name and createdAt.
const bot = { id: 'b1', name: 'Ada', createdAt: 7 } as Bot

const host = (over: Partial<TowerBotHost>): TowerBotHost => ({
  hostId: 'local',
  state: 'live',
  listed: true,
  answered: true,
  answeredAt: 100,
  readSent: 1,
  failed: false,
  bots: [bot],
  ...over
})

describe('towerBotListing', () => {
  it('is complete only for a live host that answered, and waits for the catalog to be hydrated', () => {
    expect(towerBotListing(host({}), true, 0)).toEqual({
      hostId: 'local',
      complete: true,
      readAt: 100,
      bots: [{ botId: 'b1', name: 'Ada', createdAt: 7 }]
    })
    expect(towerBotListing(host({}), false, 0)).toBeNull()
    expect(towerBotListing(host({ state: 'offline' }), true, 0)?.complete).toBe(false)
    expect(towerBotListing(host({ state: 'connecting' }), true, 0)?.complete).toBe(false)
  })

  it('sends nothing for a live host that has not answered since it connected', () => {
    expect(towerBotListing(host({ answered: false }), true, 0)).toBeNull()
    expect(towerBotListing(host({ answered: false, failed: true }), true, 0)).toBeNull()
    expect(towerBotListing(host({ answered: false, state: 'offline' }), true, 0)?.complete).toBe(
      false
    )
  })

  it('is not complete for an answer from before this window mounted, even in the same millisecond', () => {
    // Mounted after one answer (count 1) read at 100; the clock still says 100.
    expect(towerBotListing(host({ answeredAt: 100, readSent: 1 }), true, 1)).toMatchObject({
      complete: false,
      readAt: 100
    })
  })

  it('is complete after an answer since the mount, and says when that read was', () => {
    expect(towerBotListing(host({ answeredAt: 100, readSent: 2 }), true, 1)).toMatchObject({
      complete: true,
      readAt: 100
    })
  })

  it('sends nothing while the refresh after a mount is slow or has failed, and a cache has no read time', () => {
    expect(towerBotListing(host({ answered: false, answeredAt: 100 }), true, 1)).toBeNull()
    expect(towerBotListing(host({ answeredAt: null }), true, 1)).toBeNull()
  })

  it('is never complete by an answer whose read was sent before the mount, or that no ticket vouches for', () => {
    // Sent as read 3, before the office mounted at mark 5; it answered after the mount.
    expect(towerBotListing(host({ readSent: 3 }), true, 5)?.complete).toBe(false)
    expect(towerBotListing(host({ readSent: null }), true, 0)?.complete).toBe(false)
    expect(towerBotListing(host({ readSent: 6 }), true, 5)?.complete).toBe(true)
  })

  it('sends nothing for a host not read this session', () => {
    expect(towerBotListing(host({ listed: false }), true, 0)).toBeNull()
    expect(towerBotListing(host({ listed: false, failed: true }), true, 0)).toBeNull()
  })
})

describe('towerBotHostSettled', () => {
  it('waits on a live host until it answers or fails, never on an offline one', () => {
    expect(towerBotHostSettled(host({ listed: false }))).toBe(false)
    expect(towerBotHostSettled(host({ listed: false, failed: true }))).toBe(true)
    expect(towerBotHostSettled(host({ listed: true }))).toBe(true)
    expect(towerBotHostSettled(host({ listed: false, state: 'offline' }))).toBe(true)
  })
})
