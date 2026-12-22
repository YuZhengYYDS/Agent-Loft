import { expect, it, vi } from 'vitest'
import type { ExecutionHostId } from '../../../../../shared/execution-host/execution-host'
import {
  publishBots,
  readBotHostAnsweredAt,
  readBotHostAnsweredThisConnection,
  setBotHostListing
} from '@/lib/bot-catalog-snapshot'

const REMOTE: ExecutionHostId = 'runtime:r'
const answer = { threadReplies: false, webhooks: undefined }
const listing = (state: 'live' | 'offline'): void => {
  setBotHostListing({
    hosts: [
      { hostId: 'local', state: 'live' },
      { hostId: REMOTE, state }
    ],
    updateNeeded: []
  })
}

it('does not count an answer from before a reconnect, not even an identical one until it arrives', () => {
  listing('live')
  expect(readBotHostAnsweredThisConnection(REMOTE)).toBe(false)
  publishBots([], answer, REMOTE)
  expect(readBotHostAnsweredThisConnection(REMOTE)).toBe(true)

  listing('offline')
  listing('live')
  expect(readBotHostAnsweredThisConnection(REMOTE)).toBe(false)
  publishBots([], answer, REMOTE)
  expect(readBotHostAnsweredThisConnection(REMOTE)).toBe(true)
})

it('gives every read its own, later time, whatever the clock does', () => {
  const host: ExecutionHostId = 'runtime:t'
  setBotHostListing({
    hosts: [
      { hostId: 'local', state: 'live' },
      { hostId: host, state: 'live' }
    ],
    updateNeeded: []
  })
  vi.useFakeTimers()
  try {
    vi.setSystemTime(200)
    publishBots([], answer, host)
    expect(readBotHostAnsweredAt(host)).toBe(200)
    publishBots([], answer, host)
    expect(readBotHostAnsweredAt(host)).toBe(201)
    vi.setSystemTime(199)
    publishBots([], answer, host)
    expect(readBotHostAnsweredAt(host)).toBe(202)
    vi.setSystemTime(5_000)
    expect(readBotHostAnsweredAt(host)).toBe(202)
    publishBots([], answer, host)
    expect(readBotHostAnsweredAt(host)).toBe(5_000)
  } finally {
    vi.useRealTimers()
  }
})
