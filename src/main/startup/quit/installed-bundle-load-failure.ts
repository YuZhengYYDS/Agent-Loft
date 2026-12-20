// The installed bundle was replaced or removed under this running process: seen either by the
// launch identity check (installed-bundle-replacement) or, here, by one of the app's own files (a
// chunk or a worker entry) failing to load as missing under the bundle path. Either way this process
// offers to quit, once per run, and never relaunches itself. Plain-Node entries import this too;
// there process.resourcesPath is unset and nothing is noted.

const MISSING_CODES: ReadonlySet<unknown> = new Set([
  'MODULE_NOT_FOUND',
  'ERR_MODULE_NOT_FOUND',
  'ENOENT'
])

let failed = false
let listener: (() => void) | undefined
let quitOffer: (() => Promise<boolean>) | undefined

function bundleRoot(): string | null {
  const root: unknown = Reflect.get(process, 'resourcesPath')
  return typeof root === 'string' && root.length > 0 ? root : null
}

/** Owners pass load errors here: a missing file under the app bundle is noted, once. */
export function noteBundleLoadFailure(error: unknown): void {
  if (failed || typeof error !== 'object' || error === null) {
    return
  }
  const root = bundleRoot()
  const where = `${String(Reflect.get(error, 'message') ?? '')}\n${String(Reflect.get(error, 'path') ?? '')}`
  if (!root || !MISSING_CODES.has(Reflect.get(error, 'code')) || !where.includes(root)) {
    return
  }
  markInstalledBundleReplaced()
}

/** Either signal: noted once, final for the run. */
export function markInstalledBundleReplaced(): void {
  if (!failed) {
    failed = true
    listener?.()
  }
}

/** Final for the run: this process stays the build it started as until it quits. */
export function installedBundleReplacedSeen(): boolean {
  return failed
}

/** Told at once if the failure was already noted. */
export function onInstalledBundleLoadFailure(next: () => void): void {
  listener = next
  if (failed) {
    next()
  }
}

/** The quit prompt, installed once the app can show one. */
export function setInstalledBundleQuitOffer(offer: () => Promise<boolean>): void {
  quitOffer = offer
}

/** Asks once per run to quit and open the app again; true when the person chose to quit. A
 *  relaunch by this process would keep its old identity for macOS permission checks. */
export function offerQuitForReplacedBundle(): Promise<boolean> {
  return quitOffer?.() ?? Promise.resolve(false)
}
