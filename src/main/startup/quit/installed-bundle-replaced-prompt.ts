import type { MessageBoxOptions, MessageBoxReturnValue } from 'electron'
import { translateMain } from '../../i18n/main-i18n'
import type { InstalledBundleChange } from './installed-bundle-replacement'

export type InstalledBundleReplacedPromptDeps = {
  readChange: () => Promise<InstalledBundleChange>
  isQuitting: () => boolean
  showMessageBox: (options: MessageBoxOptions) => Promise<MessageBoxReturnValue>
  /** A normal quit; the person opens the app again, since macOS rechecks permissions only then. */
  quit: () => void
  recordBreadcrumb: (change: InstalledBundleChange) => void
  now?: () => number
}

// Focus is the moment before the user clicks something that may lazy-load; stat once per return, not per event burst.
const RECHECK_MIN_INTERVAL_MS = 30_000

/**
 * A native dialog, because the renderer's own update card is a lazy chunk and is exactly what
 * fails to load once the archive underneath it has been replaced (#13171).
 */
export function createInstalledBundleReplacedWatch(deps: InstalledBundleReplacedPromptDeps): {
  onAppFocused: () => void
  /** Also for renderer crashes, relaunch requests and failed loads; true when the person quit. */
  offerQuit: () => Promise<boolean>
} {
  const now = deps.now ?? Date.now
  let lastCheckedAt = Number.NEGATIVE_INFINITY
  let prompted: Promise<boolean> | null = null
  let checking = false
  // Once per run: Later is final, renderer crashes and relaunch requests included.
  const offerQuit = (): Promise<boolean> => {
    if (prompted) {
      return prompted.then(() => false)
    }
    if (deps.isQuitting()) {
      return Promise.resolve(false)
    }
    prompted = deps.readChange().then((change) => {
      deps.recordBreadcrumb(change)
      return presentInstalledBundleReplacedPrompt(change, deps)
    })
    return prompted.catch(() => false)
  }
  const check = async (): Promise<void> => {
    const change = await deps.readChange()
    if (!change.changed || prompted || deps.isQuitting()) {
      return
    }
    await offerQuit()
  }
  return {
    onAppFocused: () => {
      if (
        prompted ||
        checking ||
        deps.isQuitting() ||
        now() - lastCheckedAt < RECHECK_MIN_INTERVAL_MS
      ) {
        return
      }
      lastCheckedAt = now()
      checking = true
      void check()
        .catch(() => undefined)
        .finally(() => {
          checking = false
        })
    },
    offerQuit
  }
}

async function presentInstalledBundleReplacedPrompt(
  change: InstalledBundleChange,
  deps: Pick<InstalledBundleReplacedPromptDeps, 'isQuitting' | 'showMessageBox' | 'quit'>
): Promise<boolean> {
  const detail = change.installedVersion
    ? translateMain(
        'installedBundleReplaced.detailWithVersions',
        'Version {{installedVersion}} is now installed, but this window is still running {{runningVersion}}. Until Agent Loft restarts, some panels and files may fail to open.',
        { installedVersion: change.installedVersion, runningVersion: change.runningVersion }
      )
    : translateMain(
        'installedBundleReplaced.detail',
        'The installed files no longer match the build this window is running. Until Agent Loft restarts, some panels and files may fail to open.'
      )
  const reopen = translateMain(
    'installedBundleReplaced.reopen',
    'Quit Agent Loft and open it again. Agent Loft does not relaunch itself here, because macOS checks its permissions only when it is opened anew.'
  )
  const { response } = await deps.showMessageBox({
    type: 'info',
    buttons: [
      translateMain('installedBundleReplaced.quit', 'Quit Agent Loft'),
      translateMain('installedBundleReplaced.later', 'Later')
    ],
    defaultId: 0,
    cancelId: 1,
    title: translateMain('installedBundleReplaced.title', 'Agent Loft was updated on disk'),
    message: translateMain(
      'installedBundleReplaced.message',
      'Agent Loft was updated on this computer while it was running.'
    ),
    detail: `${detail}\n\n${reopen}`
  })
  if (response !== 0) {
    return false
  }
  if (!deps.isQuitting()) {
    deps.quit()
  }
  return true
}
