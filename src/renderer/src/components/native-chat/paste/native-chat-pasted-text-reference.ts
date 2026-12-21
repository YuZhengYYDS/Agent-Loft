// Pending paste tokens track draft position through edits and never reach the agent.
import { translate } from '@/i18n/i18n'
import type { Translate } from '@/i18n/use-translate'
import { LEGACY_PASTED_TEXT_SCHEME } from '../../../../../shared/legacy/orca-persisted-names'

/** Only live I/O holds source bytes; failure and renderer exit leave an unavailable token. */
export const nativeChatPastedTextOperations = new Map<string, { scopeKey: string; text: string }>()

export function nativeChatPastedTextLabel(t: Translate = translate): string {
  return t('components.native-chat.composer.pastedTextLabel', 'Pasted text')
}

export function nativeChatPasteNotSavedNotice(t: Translate = translate): string {
  return t(
    'components.native-chat.composer.pasteNotSaved',
    'This paste was not saved. Paste it again or remove it.'
  )
}

/** Captures each token, so text split around them has the tokens at odd indices. */
const PASTED_TEXT_SCHEME = 'agent-loft-paste'
const ID_PATTERN = '[0-9a-f-]{36}'
export const NATIVE_CHAT_PASTED_TEXT_TOKEN = new RegExp(
  `(\\[Pasted text\\]\\((?:${PASTED_TEXT_SCHEME}|${LEGACY_PASTED_TEXT_SCHEME}):${ID_PATTERN}\\))`
)

export function nativeChatPastedTextToken(id: string): string {
  return `[Pasted text](${PASTED_TEXT_SCHEME}:${id})`
}

/** Drafts a 1.7.x build saved in localStorage carry the old scheme; both stay readable. */
export function nativeChatPastedTextTokens(id: string): string[] {
  return [nativeChatPastedTextToken(id), `[Pasted text](${LEGACY_PASTED_TEXT_SCHEME}:${id})`]
}

export function nativeChatTextHasPastedText(text: string, id: string): boolean {
  return nativeChatPastedTextTokens(id).some((token) => text.includes(token))
}

export function nativeChatPastedTextId(token: string): string | null {
  return (
    new RegExp(
      `^\\[Pasted text\\]\\((?:${PASTED_TEXT_SCHEME}|${LEGACY_PASTED_TEXT_SCHEME}):(${ID_PATTERN})\\)$`
    ).exec(token)?.[1] ?? null
  )
}
