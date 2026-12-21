import { describe, expect, it } from 'vitest'
import { readPluginEnvelope } from '../frames/plugin-protocol'
import {
  inOldPluginEnvelope,
  OLD_PLUGIN_ENVELOPE_MESSAGE,
  usesOldPluginEnvelope
} from './plugin-sdk-names'

describe('plugin frame envelope key', () => {
  it('accepts only the 1.8.0 key and names the old one in its refusal', () => {
    const message = { kind: 'req', id: 1, method: 'host.call' }
    expect(readPluginEnvelope({ loft: 1, ...message })).not.toBeNull()
    expect(readPluginEnvelope({ orca: 1, ...message })).toBeNull()
    expect(usesOldPluginEnvelope({ orca: 1, ...message })).toBe(true)
    expect(usesOldPluginEnvelope({ loft: 1, ...message })).toBe(false)
    expect(inOldPluginEnvelope({ loft: 1, kind: 'res', id: 7 })).toEqual({
      orca: 1,
      kind: 'res',
      id: 7
    })
    expect(OLD_PLUGIN_ENVELOPE_MESSAGE).toBe(
      'This plugin uses the old plugin API (message { orca: 1 }); update it to window.loft, which sends { loft: 1 }'
    )
  })
})
