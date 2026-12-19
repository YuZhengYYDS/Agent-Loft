// Once the installed bundle was replaced under this process, its worker and helper files come from
// another build that can't talk to this one (or are gone). Every worker, utility process and forked
// JS child start asks here first. Plain-Node children import this too; there it is never set.

/** Error code of a start refused because the bundle was replaced. */
export const BUNDLE_REPLACED_CODE = 'AGENT_LOFT_BUNDLE_REPLACED'
const MESSAGE = 'Agent Loft was replaced on disk while it ran; quit it and open it again.'

let replaced = false

/** Main process, once: from now on start nothing from the bundle's files. */
export function refuseStartsFromReplacedBundle(): void {
  replaced = true
}

/** Also "the replacement was seen": final for the run, this process stays the old build. */
export function startsFromReplacedBundleRefused(): boolean {
  return replaced
}

let quitOffer: (() => Promise<boolean>) | undefined

/** The quit prompt, installed once the app can show one. */
export function setInstalledBundleQuitOffer(offer: () => Promise<boolean>): void {
  quitOffer = offer
}

/** Asks the person to quit and open the app again; true when they chose to quit. A relaunch by
 *  this process would keep its old identity for macOS permission checks, so none is offered. */
export function offerQuitForReplacedBundle(): Promise<boolean> {
  return quitOffer?.() ?? Promise.resolve(false)
}

export function bundleReplacedError(what: string): Error {
  return Object.assign(new Error(`${what}: ${MESSAGE}`), { code: BUNDLE_REPLACED_CODE })
}

/** Throws the coded error when the bundle was replaced; owners report it as a failed start. */
export function refuseStartFromReplacedBundle(what: string): void {
  if (replaced) {
    throw bundleReplacedError(what)
  }
}

const MISSING_MODULE_CODES: ReadonlySet<unknown> = new Set([
  'MODULE_NOT_FOUND',
  'ERR_MODULE_NOT_FOUND',
  'ENOENT'
])
let fileMissing: (() => void) | undefined

/** Told at once when a worker fails to load a file, as one does when the bundle was replaced. */
export function onBundleFileMissing(listener: () => void): void {
  fileMissing = listener
}

/** Owners pass worker and child errors here; a missing module asks for a bundle check now. */
export function noteWorkerFailure(error: unknown): void {
  const code = typeof error === 'object' && error !== null ? Reflect.get(error, 'code') : undefined
  if (!replaced && MISSING_MODULE_CODES.has(code)) {
    fileMissing?.()
  }
}
