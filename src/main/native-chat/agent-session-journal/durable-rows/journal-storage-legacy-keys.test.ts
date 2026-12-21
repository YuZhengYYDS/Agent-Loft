import { expect, it } from 'vitest'
import { LEGACY_PERSISTED_PROPERTY_KEYS } from '../../../../shared/legacy/orca-persisted-names'
import { storedItemBody } from './journal-storage-schema'
import { storageVerdict, strictStorage } from './journal-storage-strict'

// A host journal keeps rows a 1.7.x build wrote; storage refuses a chat with a key it does not declare.
it('stores and reads the stop a 1.7.x build saved on a status row and a message block', () => {
  const legacyStop = LEGACY_PERSISTED_PROPERTY_KEYS.loftStop
  const strict = strictStorage(storedItemBody)
  const status = { kind: 'status', text: 'stopped', [legacyStop]: { cause: 'crash' } }
  expect(storageVerdict(strict, status)).toBe('stored')
  expect(strict.parse(status)).toEqual({
    kind: 'status',
    text: 'stopped',
    loftStop: { cause: 'crash' }
  })

  const block = { type: 'text', text: '', [legacyStop]: { cause: 'crash', turnItemId: 't' } }
  const message = { kind: 'message', role: 'assistant', blocks: [block] }
  expect(storageVerdict(strict, message)).toBe('stored')
  expect(strict.parse(message)).toMatchObject({
    blocks: [{ type: 'text', loftStop: { cause: 'crash', turnItemId: 't' } }]
  })
  expect(storageVerdict(strict, { ...status, unknownKey: 1 })).toBe('newer')
})
