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
  failed: false,
  bots: [bot],
  ...over
})

describe('towerBotListing', () => {
  it('is complete only for a live host that answered, once the catalog is hydrated', () => {
    expect(towerBotListing(host({}), true, 50)).toEqual({
      hostId: 'local',
      complete: true,
      readAt: 100,
      bots: [{ botId: 'b1', name: 'Ada', createdAt: 7 }]
    })
    expect(towerBotListing(host({}), false, 50)?.complete).toBe(false)
    expect(towerBotListing(host({ state: 'offline' }), true, 50)?.complete).toBe(false)
    expect(towerBotListing(host({ state: 'connecting' }), true, 50)?.complete).toBe(false)
  })

  it('sends nothing for a live host that has not answered since it connected', () => {
    expect(towerBotListing(host({ answered: false }), true, 50)).toBeNull()
    expect(towerBotListing(host({ answered: false, failed: true }), true, 50)).toBeNull()
    expect(towerBotListing(host({ answered: false, state: 'offline' }), true, 50)?.complete).toBe(
      false
    )
  })

  it('is not complete for a list read before this window mounted, which another window may have outdated', () => {
    // Window A read [b] at 100 and remounted at 200 while the host stayed live.
    expect(towerBotListing(host({ answeredAt: 100 }), true, 200)).toMatchObject({
      complete: false,
      readAt: 100
    })
  })

  it('is complete again after a read since the mount, and says when that read was', () => {
    expect(towerBotListing(host({ answeredAt: 250 }), true, 200)).toMatchObject({
      complete: true,
      readAt: 250
    })
  })

  it('sends nothing while the refresh after a mount is slow or has failed, and a cache has no read time', () => {
    expect(towerBotListing(host({ answered: false, answeredAt: 100 }), true, 200)).toBeNull()
    expect(towerBotListing(host({ answeredAt: null }), true, 200)).toBeNull()
  })

  it('sends nothing for a host not read this session', () => {
    expect(towerBotListing(host({ listed: false }), true, 50)).toBeNull()
    expect(towerBotListing(host({ listed: false, failed: true }), true, 50)).toBeNull()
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
