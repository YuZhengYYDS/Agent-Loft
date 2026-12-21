import { app } from 'electron'
import { join } from 'node:path'

let loftProfileDirectory: string | null = null

/** Browser profile ids repeat across Agent Loft profiles ("default"), so their extension data lives per Agent Loft profile. */
export function configureBrowserExtensionProfileDataDirectory(profileDirectory: string): void {
  loftProfileDirectory = profileDirectory
}

/** Root of the per-browser-profile extension stores (sync storage, grants and state, DNR). */
export function getBrowserExtensionProfileDataDirectory(): string {
  return join(loftProfileDirectory ?? app.getPath('userData'), 'browser-extensions')
}
