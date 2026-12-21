import {
  LEGACY_EXTENSION_API_TOKEN_FILE,
  LEGACY_EXTENSION_ORIGINAL_MANIFEST_FILE,
  LEGACY_EXTENSION_WORKER_WRAPPER_FILE,
  LEGACY_BROWSER_EXTENSION_API_SCHEME,
  LEGACY_BROWSER_EXTENSION_CONTENT_SCRIPT_FILE,
  LEGACY_BROWSER_EXTENSION_ORIGINAL_WORKER_FILE,
  LEGACY_BROWSER_EXTENSION_WORKER_SHIM_FILE
} from '../../legacy/orca-persisted-names'
/**
 * Wire contract between Agent Loft's worker API shim and main's per-session protocol handler.
 *
 * Why no preload: a service-worker preload crashes the renderer during GC (electron#52310), so
 * Agent Loft runs its shim inside the worker itself and talks to main over fetch. Each extension
 * session handles the scheme, which tells main the session. The request's initiator origin names
 * the extension, and the per-extension token, readable only from that extension's own files,
 * must match it, so a page that forges its initiator still lacks the token.
 */

export const BROWSER_EXTENSION_API_SCHEME = 'agent-loft-extension-api'
/** Pre-1.8.0 shims in extension copies a 1.7.x build prepared still call this scheme. */
export const BROWSER_EXTENSION_API_SCHEMES = [
  BROWSER_EXTENSION_API_SCHEME,
  LEGACY_BROWSER_EXTENSION_API_SCHEME
] as const
export const BROWSER_EXTENSION_API_CALL_URL = `${BROWSER_EXTENSION_API_SCHEME}://api/call`
/** Long-lived NDJSON response carrying the worker's events; one per running worker. */
export const BROWSER_EXTENSION_API_EVENTS_URL = `${BROWSER_EXTENSION_API_SCHEME}://api/events`

export function isBrowserExtensionApiUrl(url: string, path: 'call' | 'events'): boolean {
  return BROWSER_EXTENSION_API_SCHEMES.some((scheme) => url === `${scheme}://api/${path}`)
}

// Files Agent Loft writes into its own copy of an extension. Chromium reserves names starting with "_".
export const BROWSER_EXTENSION_WORKER_SHIM_FILE = 'agent-loft-extension-api.js'
/** A classic worker's own script, moved beside its declared path, which Agent Loft's wrapper takes. */
export const BROWSER_EXTENSION_ORIGINAL_WORKER_FILE = 'agent-loft-original-worker.js'
/** Older builds' worker wrapper, left in the folders they prepared; this build never loads it. */
export const BROWSER_EXTENSION_LEGACY_WORKER_WRAPPER_FILE = LEGACY_EXTENSION_WORKER_WRAPPER_FILE
export const BROWSER_EXTENSION_WORKER_TOKEN_FILE = LEGACY_EXTENSION_API_TOKEN_FILE
/** Agent Loft's content script, listed first in each of the extension's isolated-world content scripts. */
export const BROWSER_EXTENSION_CONTENT_SCRIPT_FILE = 'agent-loft-content-script-api.js'
/** What a 1.7.x build wrote into an extension copy; the next prepare replaces and deletes them. */
export const BROWSER_EXTENSION_LEGACY_WORKER_SHIM_FILE = LEGACY_BROWSER_EXTENSION_WORKER_SHIM_FILE
export const BROWSER_EXTENSION_LEGACY_CONTENT_SCRIPT_FILE =
  LEGACY_BROWSER_EXTENSION_CONTENT_SCRIPT_FILE
export const BROWSER_EXTENSION_LEGACY_ORIGINAL_WORKER_FILE =
  LEGACY_BROWSER_EXTENSION_ORIGINAL_WORKER_FILE
/** The extension's own manifest, kept so a later shim or Agent Loft update can rewrite from it. */
export const BROWSER_EXTENSION_ORIGINAL_MANIFEST_FILE = LEGACY_EXTENSION_ORIGINAL_MANIFEST_FILE

/** Body of every POST; `request` is a BrowserExtensionInvokeRequest for calls, absent for events. */
export type BrowserExtensionWorkerRequestBody = { token: string; request?: unknown }

// Why an escape: undefined is the lone ESCAPE, and a real string starting with it gains one more,
// so no extension string can decode as undefined.
const ESCAPE = '\u0000'

/** JSON that keeps `undefined` (optional arguments in tuples, absent event args). */
export function encodeBrowserExtensionWireJson(value: unknown): string {
  return JSON.stringify(value, (_key, entry: unknown) =>
    entry === undefined
      ? ESCAPE
      : typeof entry === 'string' && entry.startsWith(ESCAPE)
        ? ESCAPE + entry
        : entry
  )
}

export function decodeBrowserExtensionWireJson(text: string): unknown {
  return JSON.parse(text, (_key, entry: unknown) =>
    typeof entry !== 'string' || !entry.startsWith(ESCAPE)
      ? entry
      : entry === ESCAPE
        ? undefined
        : entry.slice(1)
  )
}
