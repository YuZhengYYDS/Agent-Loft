import type { Store } from '../persistence/loading-store/store'
import { listRunningWslDistrosAsync } from '../wsl/discovery/distro-catalog'
import { runWslProcess } from '../wsl/execution/wsl-runner'
import { scheduleWslDataDirMoves } from './wsl-data-dir-move'

const MOVE_TIMEOUT_MS = 60_000

/** Windows desktop only: WSL account homes live in the guests it runs. */
export function startWslDataDirMoves(store: Store): () => void {
  return scheduleWslDataDirMoves(store, async (distro, script) => {
    // A stopped distro is not booted for this; the next pass tries it again.
    const running = await listRunningWslDistrosAsync({ requireConfirmed: true })
    if (!running.some((name) => name.toLowerCase() === distro.toLowerCase())) {
      return { code: null, stdout: '' }
    }
    return runWslProcess({
      distro,
      loginPath: 'none',
      script,
      shell: 'bash',
      timeoutMs: MOVE_TIMEOUT_MS
    })
  })
}
