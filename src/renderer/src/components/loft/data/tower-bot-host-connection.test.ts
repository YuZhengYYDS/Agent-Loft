import { expect, it } from 'vitest'
import type { ExecutionHostId } from '../../../../../shared/execution-host/execution-host'
import {
  publishBots,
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
