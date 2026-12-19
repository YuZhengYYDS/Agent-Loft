import { app } from 'electron'
import { lstatBigInt } from '../../filesystem/asar-transparent-fs'
import { readAsarHeaderDigest, readAsarPackageVersion } from './asar-package-version'
import { refuseStartsFromReplacedBundle } from '../../worker-threads/replaced-bundle-starts'

export type InstalledBundleChange = {
  changed: boolean
  runningVersion: string
  /** Version now installed on disk; null when it cannot be read from the archive. */
  installedVersion: string | null
}

// Package managers (Homebrew casks, deb/rpm) can swap the bundle under a running Orca: renderer
// files then come from the new build while this main process still runs the old one. The renderer
// lives in app.asar.unpacked, but those installers replace app.asar with it, so app.asar stands in.
let launchIdentity: Promise<BundleIdentity | null> | undefined

type BundleIdentity = { file: string; place: string; content: string | null }

async function readBundleFile(): Promise<Omit<BundleIdentity, 'content'> | null> {
  try {
    // Why original-fs: patched fs reports app.asar as a directory with a fixed inode.
    const stats = await lstatBigInt(app.getAppPath())
    const place = `${stats.dev}:${stats.ino}:${stats.size}`
    return { file: `${place}:${stats.mtimeNs}`, place }
  } catch {
    return null
  }
}

async function readBundleIdentity(): Promise<BundleIdentity | null> {
  const file = await readBundleFile()
  return file && { ...file, content: await readAsarHeaderDigest(app.getAppPath()) }
}

/** Call once at startup, before any renderer can ask; later calls keep the first identity. */
export function recordLaunchBundleIdentity(): void {
  // Dev builds serve the renderer from Vite, so a reload there always matches main.
  if (app.isPackaged) {
    launchIdentity ??= readBundleIdentity()
  }
}

/** A missing bundle (install still in progress) is not reported: a restart could not relaunch.
 *  Decided on content: a touch, backup or metadata write that leaves the archive's header (every
 *  file's hash) alone is no replacement, and neither is the same build copied in again. */
export async function isInstalledBundleReplaced(): Promise<boolean> {
  if (!launchIdentity) {
    return false
  }
  const [atLaunch, current] = await Promise.all([launchIdentity, readBundleFile()])
  if (atLaunch === null || current === null || current.file === atLaunch.file) {
    return false
  }
  if (atLaunch.content === null) {
    return current.place !== atLaunch.place
  }
  const content = await readAsarHeaderDigest(app.getAppPath())
  return content !== null && content !== atLaunch.content
}

let replacedSeen = false
let quitOffer: (() => Promise<boolean>) | undefined

/** Final for the run: once replaced, this process stays the old build until it quits, and starts
 *  no worker or helper process from the new build's files. */
export async function checkInstalledBundleReplaced(): Promise<boolean> {
  if (!replacedSeen && (await isInstalledBundleReplaced())) {
    replacedSeen = true
    refuseStartsFromReplacedBundle()
  }
  return replacedSeen
}

export function installedBundleReplacedSeen(): boolean {
  return replacedSeen
}

/** The quit prompt, installed once the app can show one. */
export function setInstalledBundleQuitOffer(offer: () => Promise<boolean>): void {
  quitOffer = offer
}

/** Asks the person to quit and open the app again; true when they chose to quit. A relaunch by
 *  this process would keep its old identity for macOS permission checks, so none is offered. */
export function offerQuitForReplacedBundle(): Promise<boolean> {
  return quitOffer?.() ?? Promise.resolve(false)
}

export async function readInstalledBundleChange(): Promise<InstalledBundleChange> {
  const runningVersion = app.getVersion()
  const changed = await checkInstalledBundleReplaced()
  return {
    changed,
    runningVersion,
    installedVersion: changed ? await readAsarPackageVersion(app.getAppPath()) : runningVersion
  }
}
