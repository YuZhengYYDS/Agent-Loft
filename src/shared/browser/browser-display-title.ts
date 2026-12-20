import { redactKagiSessionToken } from './navigation/browser-url'
import { LOFT_BROWSER_BLANK_URL } from './browser-blank-page'

export function getBrowserDisplayTitle(title: string | null | undefined, url: string): string {
  if (
    url === 'about:blank' ||
    url === LOFT_BROWSER_BLANK_URL ||
    title === 'about:blank' ||
    title === LOFT_BROWSER_BLANK_URL
  ) {
    return 'New Tab'
  }
  return redactKagiSessionToken(title || url) || 'New Tab'
}
