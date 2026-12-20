import { expect, it } from 'vitest'
import { BOT_ITEM_MAIL_SENDER } from '../../../../../shared/bots/bot-item-mail-sender'
import { callerMailProvenance } from './message-loft-provenance'

it('rejects spoofing both system identities without reserving neighboring names', () => {
  expect(BOT_ITEM_MAIL_SENDER).toBe('agent-loft:items')
  for (const from of ['agent-loft:items', 'orca:items']) {
    expect(() => callerMailProvenance({ from })).toThrow()
    expect(() => callerMailProvenance({ from, orcaAuthored: 'item-mail' })).not.toThrow()
    expect(() => callerMailProvenance({ from: from + '2' })).not.toThrow()
  }
})
