export type InstalledBundleRestartGateDeps = {
  isInstalledBundleReplaced: () => Promise<boolean>
  isQuitting: () => boolean
  /** The quit prompt; true when the person chose to quit. Never a relaunch: one by this process
   *  keeps its old identity for macOS permission checks. */
  offerQuit: () => Promise<boolean>
  recordRendererExitBreadcrumb: () => void
}

export type InstalledBundleRestartGate = {
  onRendererExit: () => Promise<void>
  /** Releases the reload hold and wakes held-back renderer recovery. */
  onQuitAborted: () => void
  onReloadHoldReleased: (listener: () => void) => () => void
  isReloadSuppressed: () => boolean
}

/**
 * A main renderer that dies after the bundle on disk was replaced cannot be reloaded: the new
 * renderer meets the old main process and dies or loads blank again. Only quitting and opening the
 * app again recovers, so reloads wait while the quit prompt asks; Later hands recovery back.
 */
export function createInstalledBundleRestartGate(
  deps: InstalledBundleRestartGateDeps
): InstalledBundleRestartGate {
  let checking = false
  // Only a confirmed replacement holds back reloads; a slow or negative check must not strand the window.
  let reloadSuppressed = false
  const releaseListeners = new Set<() => void>()

  const releaseReloadHold = (): void => {
    if (!reloadSuppressed) {
      return
    }
    reloadSuppressed = false
    for (const listener of releaseListeners) {
      listener()
    }
  }

  return {
    onRendererExit: async () => {
      if (checking || reloadSuppressed || deps.isQuitting()) {
        return
      }
      checking = true
      try {
        if (!(await deps.isInstalledBundleReplaced()) || deps.isQuitting()) {
          return
        }
        reloadSuppressed = true
        deps.recordRendererExitBreadcrumb()
        // Quit holds the reload until it lands or is vetoed (onQuitAborted).
        if (!(await deps.offerQuit())) {
          releaseReloadHold()
        }
      } catch (error) {
        releaseReloadHold()
        console.warn(
          '[app] Could not offer to quit for a replaced bundle after renderer exit:',
          error instanceof Error ? error.name : typeof error
        )
      } finally {
        checking = false
      }
    },
    onQuitAborted: releaseReloadHold,
    onReloadHoldReleased: (listener) => {
      releaseListeners.add(listener)
      return () => releaseListeners.delete(listener)
    },
    isReloadSuppressed: () => reloadSuppressed
  }
}
