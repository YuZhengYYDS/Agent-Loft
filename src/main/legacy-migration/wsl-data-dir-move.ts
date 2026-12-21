import type { GlobalSettings } from '../../shared/settings/global-settings-types'
import {
  WSL_DATA_DIR_STEP_ID,
  distrosWithLegacyWslDataDirPaths,
  parseWslDataDirMoveOutput,
  withMovedWslDataDirPaths,
  wslDataDirMoveScript,
  type WslDataDirMoveOutcome
} from './wsl-data-dir-steps'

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

/** Saved WSL account paths follow the guest folder only once it has moved. */
function rewriteMovedAccounts(store: WslDataDirMoveStore, distro: string): void {
  const settings = store.getSettings()
  const codex = settings.codexManagedAccounts.map((a) => withMovedWslDataDirPaths(a, distro))
  const claude = settings.claudeManagedAccounts.map((a) => withMovedWslDataDirPaths(a, distro))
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
    let outcome: WslDataDirMoveOutcome | null = null
    try {
      const result = await run(distro, wslDataDirMoveScript())
      outcome =
        result.code === 0 && !result.timedOut ? parseWslDataDirMoveOutput(result.stdout) : null
    } catch (error) {
      log(`${WSL_DATA_DIR_STEP_ID} in ${distro} failed: ${String(error)}`)
    }
    outcomes.set(distro, outcome)
    if (outcome?.state === 'moved') {
      rewriteMovedAccounts(store, distro)
      log(`${WSL_DATA_DIR_STEP_ID} moved ${distro}'s data folder and its saved account paths`)
    } else if (outcome?.state === 'deferred') {
      log(`${WSL_DATA_DIR_STEP_ID} waits in ${distro}: processes ${outcome.pids.join(', ')} use it`)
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
  retryMs = RETRY_MS
): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null
  let stopped = false
  const pass = async (): Promise<void> => {
    const outcomes = await moveWslDataDirs(store, run).catch(() => new Map())
    const pending = [...outcomes.values()].some(
      (outcome) => outcome === null || outcome.state === 'deferred'
    )
    if (pending && !stopped) {
      timer = setTimeout(() => void pass(), retryMs)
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
