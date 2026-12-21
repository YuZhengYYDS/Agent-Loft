import type { GlobalSettings } from '../../shared/settings/global-settings-types'
import {
  WSL_DATA_DIR_STEP_ID,
  distrosWithLegacyWslDataDirPaths,
  parseWslDataDirMoveOutput,
  withMovedWslDataDirPaths,
  wslDataDirMoveScript,
  type WslDataDirMoveOutcome
} from './wsl-data-dir-steps'
import { holdWslLaunchesDuring } from './wsl-data-dir-move-hold'

type AccountSettings = Pick<GlobalSettings, 'codexManagedAccounts' | 'claudeManagedAccounts'>

export type WslDataDirMoveStore = {
  getSettings(): AccountSettings
  updateSettings(patch: Partial<AccountSettings>, options?: { notifyListeners?: boolean }): void
}

export type RunGuestScript = (
  distro: string,
  script: string
) => Promise<{ code: number | null; stdout: string; timedOut?: boolean }>

const RETRY_MS = 15 * 60_000
// A pass that timed out or met another may already have moved the folder: look again soon.
const SOON_MS = 60_000

/** Saved WSL account paths follow the guest folder only once it has moved, and only under its home. */
function rewriteMovedAccounts(store: WslDataDirMoveStore, distro: string, home: string): void {
  const settings = store.getSettings()
  const moved = <T extends Parameters<typeof withMovedWslDataDirPaths>[0]>(account: T): T =>
    withMovedWslDataDirPaths(account, distro, home)
  const codex = settings.codexManagedAccounts.map(moved)
  const claude = settings.claudeManagedAccounts.map(moved)
  const changed =
    codex.some((account, index) => account !== settings.codexManagedAccounts[index]) ||
    claude.some((account, index) => account !== settings.claudeManagedAccounts[index])
  if (changed) {
    store.updateSettings(
      { codexManagedAccounts: codex, claudeManagedAccounts: claude },
      { notifyListeners: true }
    )
  }
}

/**
 * `1.8.0/wsl-data-dir`: for each distro a saved account still points into `~/.local/share/orca`,
 * move that folder in the guest, then the saved paths. It needs the guest and the loaded profile,
 * so it runs after startup rather than in the runner; it ends when no saved path is old.
 */
export async function moveWslDataDirs(
  store: WslDataDirMoveStore,
  run: RunGuestScript,
  log: (message: string) => void = (message) => console.warn(`[legacy-migration] ${message}`)
): Promise<Map<string, WslDataDirMoveOutcome | null>> {
  const settings = store.getSettings()
  const distros = distrosWithLegacyWslDataDirPaths([
    ...settings.codexManagedAccounts,
    ...settings.claudeManagedAccounts
  ])
  const outcomes = new Map<string, WslDataDirMoveOutcome | null>()
  for (const distro of distros) {
    // Launches into this distro wait from the check to the rewrite, so none starts on the old paths.
    const outcome = await holdWslLaunchesDuring(distro, async () => {
      let result: WslDataDirMoveOutcome | null = null
      try {
        const ran = await run(distro, wslDataDirMoveScript())
        // A timed-out guest may still finish the move; the next pass, soon, reads what it did.
        result = ran.timedOut
          ? { state: 'busy' }
          : ran.code === 0
            ? parseWslDataDirMoveOutput(ran.stdout)
            : null
      } catch (error) {
        log(`${WSL_DATA_DIR_STEP_ID} in ${distro} failed: ${String(error)}`)
      }
      if (result?.state === 'moved') {
        rewriteMovedAccounts(store, distro, result.home)
      }
      return result
    })
    outcomes.set(distro, outcome)
    if (outcome?.state === 'moved') {
      log(`${WSL_DATA_DIR_STEP_ID} moved ${distro}'s data folder and its saved account paths`)
    } else if (outcome?.state === 'deferred') {
      log(
        outcome.pids.length > 0
          ? `${WSL_DATA_DIR_STEP_ID} waits in ${distro}: processes ${outcome.pids.join(', ')} use it`
          : `${WSL_DATA_DIR_STEP_ID} waits in ${distro}: it could not check what uses the folder`
      )
    } else if (outcome?.state === 'refused') {
      log(
        `${WSL_DATA_DIR_STEP_ID} leaves ${distro}'s data folder: it is a symlink or a mount point`
      )
    } else if (outcome?.state === 'failed') {
      log(`${WSL_DATA_DIR_STEP_ID} could not move ${distro}'s data folder; its saved paths stay`)
    } else if (outcome?.state === 'busy') {
      log(`${WSL_DATA_DIR_STEP_ID} in ${distro} is still running or locked; it looks again soon`)
    } else if (outcome === null) {
      log(`${WSL_DATA_DIR_STEP_ID} in ${distro} gave no result; it runs again later`)
    }
  }
  return outcomes
}

/** Runs now and again while a distro waits or gives no result. */
export function scheduleWslDataDirMoves(
  store: WslDataDirMoveStore,
  run: RunGuestScript,
  retryMs = RETRY_MS,
  soonMs = SOON_MS
): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null
  let stopped = false
  const pass = async (): Promise<void> => {
    const outcomes = [...(await moveWslDataDirs(store, run).catch(() => new Map())).values()]
    const soon = outcomes.some((outcome) => outcome?.state === 'busy')
    const later = outcomes.some(
      (outcome) => outcome === null || outcome.state === 'deferred' || outcome.state === 'failed'
    )
    if ((soon || later) && !stopped) {
      timer = setTimeout(() => void pass(), soon ? Math.min(soonMs, retryMs) : retryMs)
      timer.unref?.()
    }
  }
  void pass()
  return () => {
    stopped = true
    if (timer) {
      clearTimeout(timer)
    }
  }
}
