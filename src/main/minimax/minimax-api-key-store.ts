import { createEncryptedApiKeyFileStore } from '../credentials/encrypted-api-key-file-store'
import { LEGACY_MINIMAX_API_KEY_ENVELOPE } from '../../shared/legacy/orca-persisted-names'

const store = createEncryptedApiKeyFileStore({
  fileName: 'minimax-api-key.enc',
  envelopePrefix: 'agent-loft-minimax-api-key:v1:',
  legacyEnvelopePrefix: LEGACY_MINIMAX_API_KEY_ENVELOPE,
  providerLabel: 'MiniMax',
  logScope: 'minimax'
})

export const hasMiniMaxApiKey = store.has
export const getMiniMaxApiKeyProtection = store.protection
export const saveMiniMaxApiKey = store.save
export const readMiniMaxApiKey = store.read
export const clearMiniMaxApiKey = store.clear
export const miniMaxApiKeyEnvelopeFile = store.envelopeFile
