import { app } from 'electron'
import { readAsarPackageVersion } from './asar-package-version'
import { installedBundleLoadFailed } from './installed-bundle-load-failure'

export type InstalledBundleChange = {
  changed: boolean
  runningVersion: string
  /** Version now installed on disk; null when it cannot be read from the archive. */
  installedVersion: string | null
}

/** Replaced means one of this app's own files failed to load as missing (installed-bundle-load-failure). */
export async function isInstalledBundleReplaced(): Promise<boolean> {
  return installedBundleLoadFailed()
}

export async function readInstalledBundleChange(): Promise<InstalledBundleChange> {
  const runningVersion = app.getVersion()
  const changed = installedBundleLoadFailed()
  return {
    changed,
    runningVersion,
    installedVersion: changed ? await readAsarPackageVersion(app.getAppPath()) : runningVersion
  }
}
