import { expect, it, vi } from 'vitest'
import type { ExecutionHostId } from '../../../../../shared/execution-host/execution-host'
import {
  publishBots,
  readBotHostAnsweredThisConnection,
  setBotHostListing
} from '@/lib/bot-catalog-snapshot'
import { sendBotHostLinkRead } from '@/lib/bot-host-link-read'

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

it('gives every read its own, later send time, whatever the clock does', () => {
  vi.useFakeTimers()
  try {
    vi.setSystemTime(200)
    expect(sendBotHostLinkRead('runtime:t').sentAt).toBe(200)
    expect(sendBotHostLinkRead('runtime:t').sentAt).toBe(201)
    vi.setSystemTime(199)
    expect(sendBotHostLinkRead('local').sentAt).toBe(202)
    vi.setSystemTime(5_000)
    expect(sendBotHostLinkRead('runtime:t').sentAt).toBe(5_000)
  } finally {
    vi.useRealTimers()
  }
})
