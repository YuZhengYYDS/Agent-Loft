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
  failed: false,
  bots: [bot],
  ...over
})

describe('towerBotListing', () => {
  it('is complete only for a live host that answered, once the catalog is hydrated', () => {
    expect(towerBotListing(host({}), true)).toEqual({
      hostId: 'local',
      complete: true,
      bots: [{ botId: 'b1', name: 'Ada', createdAt: 7 }]
    })
    expect(towerBotListing(host({}), false)?.complete).toBe(false)
    expect(towerBotListing(host({ state: 'offline' }), true)?.complete).toBe(false)
    expect(towerBotListing(host({ state: 'connecting' }), true)?.complete).toBe(false)
  })

  it('sends nothing for a live host that has not answered since it connected', () => {
    expect(towerBotListing(host({ answered: false }), true)).toBeNull()
    expect(towerBotListing(host({ answered: false, failed: true }), true)).toBeNull()
    expect(towerBotListing(host({ answered: false, state: 'offline' }), true)?.complete).toBe(false)
  })

  it('sends nothing for a host not read this session', () => {
    expect(towerBotListing(host({ listed: false }), true)).toBeNull()
    expect(towerBotListing(host({ listed: false, failed: true }), true)).toBeNull()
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
