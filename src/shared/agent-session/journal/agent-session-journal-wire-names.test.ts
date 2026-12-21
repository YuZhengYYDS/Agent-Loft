import { describe, expect, it } from 'vitest'
import {
  currentWireResponse,
  hasLegacyWireParams,
  rpcParamsForPeer
} from '../../remote-runtime/protocol/loft-wire-names'
import { LOFT_WIRE_NAMES_RUNTIME_CAPABILITY } from '../../remote-runtime/protocol/loftd-runtime-capabilities'

// Hardcoded 1.7.x spellings: a 1.7.x host names Agent Loft's items `orca:<id>` and its frames `orca`.
const legacyPage = {
  items: [
    {
      itemId: 'orca:msg-1',
      revision: 1,
      turnScope: { kind: 'turn', turnItemId: 'orca:turn-1' },
      body: {
        kind: 'message',
        role: 'user',
        userItemId: 'orca:msg-1',
        blocks: [
          { type: 'text', text: 'reply to orca:msg-0 and orca · reply-boundary' },
          {
            type: 'provider-frame',
            providerFrame: { provider: 'orca', kind: 'reply-boundary', payload: { id: 'orca:x' } }
          }
        ]
      }
    },
    { itemId: 'claude:s:u1', revision: 2, body: { kind: 'message', text: 'orca:msg-1' } }
  ],
  removedItemIds: ['orca:old', 'codex:t:1'],
  submissions: [{ clientMessageId: 'msg-1', providerItemId: 'orca:msg-1' }]
}

describe('journal names on the wire', () => {
  it('reads a 1.7.x reply in 1.8.0 names and leaves every other string as sent', () => {
    const read = currentWireResponse({ ok: true as const, result: legacyPage })
    expect(read.result).toEqual({
      items: [
        {
          itemId: 'loft:msg-1',
          revision: 1,
          turnScope: { kind: 'turn', turnItemId: 'loft:turn-1' },
          body: {
            kind: 'message',
            role: 'user',
            userItemId: 'loft:msg-1',
            blocks: [
              { type: 'text', text: 'reply to orca:msg-0 and orca · reply-boundary' },
              {
                type: 'provider-frame',
                providerFrame: {
                  provider: 'loft',
                  kind: 'reply-boundary',
                  payload: { id: 'orca:x' }
                }
              }
            ]
          }
        },
        { itemId: 'claude:s:u1', revision: 2, body: { kind: 'message', text: 'orca:msg-1' } }
      ],
      removedItemIds: ['loft:old', 'codex:t:1'],
      submissions: [{ clientMessageId: 'msg-1', providerItemId: 'loft:msg-1' }]
    })
    // A 1.8.0 reply is read as sent, and reading twice changes nothing more.
    const current = { ok: true as const, result: read.result }
    expect(currentWireResponse(current)).toBe(current)
  })

  it('sends a 1.7.x peer its own item ids and a 1.8.0 peer the new ones', () => {
    const params = { sessionId: 's', itemId: 'loft:msg-1', turnItemId: 'claude:s:t1' }
    expect(hasLegacyWireParams(params)).toBe(true)
    expect(rpcParamsForPeer(params, ['agentSession.rewind.v1'])).toEqual({
      sessionId: 's',
      itemId: 'orca:msg-1',
      turnItemId: 'claude:s:t1'
    })
    expect(rpcParamsForPeer(params, null)).toEqual({ ...params, itemId: 'orca:msg-1' })
    expect(rpcParamsForPeer(params, [LOFT_WIRE_NAMES_RUNTIME_CAPABILITY])).toBe(params)
    const unnamed = { sessionId: 's', text: 'loft:msg-1' }
    expect(hasLegacyWireParams(unnamed)).toBe(false)
    expect(rpcParamsForPeer(unnamed, null)).toBe(unnamed)
  })
})
