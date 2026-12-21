// The Agent Loft web console, where team and admin settings are managed. The desktop only links to it;
// main opens the page in the system browser through a single-use ticket URL from auth.
import type { LoftProfileAuthStatus } from './loft-profiles/loft-profiles'

/** The capability auth sets for accounts that can use the web console. */
export const LOFT_CLOUD_CONSOLE_CAPABILITY = 'billing'

const LOFT_CLOUD_CONSOLE_SECTIONS = ['home'] as const
export type LoftCloudConsoleSection = (typeof LOFT_CLOUD_CONSOLE_SECTIONS)[number]

export type LoftCloudConsoleOpenArgs = { section: LoftCloudConsoleSection }

export type LoftCloudConsoleOpenResult =
  /** `ticketError`: a signed-in desktop's ticket failed or pointed off the allowed origins. */
  | { status: 'opened'; signedIn: boolean; ticketError?: 'failed' | 'rejected' }
  | { status: 'unconfigured' }
  | { status: 'failed'; error: string }

export function isLoftCloudConsoleSection(value: unknown): value is LoftCloudConsoleSection {
  return LOFT_CLOUD_CONSOLE_SECTIONS.some((section) => section === value)
}

/** UI only: the console re-checks access server side. */
export function isLoftCloudConsoleAvailable(auth: LoftProfileAuthStatus | null): boolean {
  return (
    auth?.state === 'connected' && auth.capabilities?.flags[LOFT_CLOUD_CONSOLE_CAPABILITY] === true
  )
}
