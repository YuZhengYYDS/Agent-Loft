import { runWslProcess } from '../execution/wsl-runner'
import {
  fishHistorySessionCounterpart,
  fishHistorySessionName,
  isSafeFishHistorySession,
  legacyFishHistorySessionName
} from '../../pty/history/fish-history-session'
import { isWslDistroRunning } from '../discovery/wsl-background-distro-gate'

/** Stopped distros must wait for a later cleanup; GC cannot boot them. */
export type WslFishHistoryCleanupOutcome = 'deleted' | 'skipped' | 'distro-stopped'

/** Join identical cleanups; the tombstone scheduler bounds concurrency across different sessions. */
const cleanupsInFlight = new Map<string, Promise<WslFishHistoryCleanupOutcome>>()

/** Resolve data home inside the distro, rejecting relative XDG_DATA_HOME as fish does. */
function fishCleanupScript(session: string): string {
  return [
    'set -l data_home $XDG_DATA_HOME',
    'string match -qr "^/" -- $data_home; or set data_home "$HOME/.local/share"',
    `command rm -f -- "$data_home/fish/${session}_history" "$data_home/fish/${session}_history".merging-* "$data_home/fish/${fishHistorySessionCounterpart(session)}_history" "$data_home/fish/${fishHistorySessionCounterpart(session)}_history".merging-*`
  ].join('; ')
}

export function deleteWslFishHistoryFile(
  distro: string,
  session: string,
  run: typeof runWslProcess = runWslProcess,
  isRunning: (distro: string) => Promise<boolean> = isWslDistroRunning
): Promise<WslFishHistoryCleanupOutcome> {
  if (!distro.trim() || !isSafeFishHistorySession(session)) {
    return Promise.resolve('skipped')
  }
  const key = `${distro}\0${session}`
  const existing = cleanupsInFlight.get(key)
  if (existing) {
    return existing
  }
  const cleanup = runCleanup(distro, session, run, isRunning).finally(() => {
    cleanupsInFlight.delete(key)
  })
  cleanupsInFlight.set(key, cleanup)
  return cleanup
}

async function runCleanup(
  distro: string,
  session: string,
  run: typeof runWslProcess,
  isRunning: (distro: string) => Promise<boolean>
): Promise<WslFishHistoryCleanupOutcome> {
  if (!(await isRunning(distro))) {
    return 'distro-stopped'
  }
  const result = await run({
    distro,
    // Prefer login PATH for fish installed by linuxbrew/nix, but permit the default PATH if probing fails.
    loginPath: 'preferred',
    program: 'fish',
    args: ['--command', fishCleanupScript(session)],
    timeoutMs: 5_000
  })
  if (result.code !== 0 || result.timedOut) {
    throw new Error(
      `wsl fish history cleanup failed for ${distro}: code=${result.code} timedOut=${result.timedOut}`
    )
  }
  return 'deleted'
}

export function __resetWslFishHistoryCleanups(): void {
  cleanupsInFlight.clear()
}

/** Await each cleanup once so settled entries awaiting finally removal cannot starve the event loop. */
export async function flushWslFishHistoryCleanups(): Promise<void> {
  const awaited = new Set<Promise<WslFishHistoryCleanupOutcome>>()
  let pending = [...cleanupsInFlight.values()]
  while (pending.length > 0) {
    for (const cleanup of pending) {
      awaited.add(cleanup)
    }
    await Promise.allSettled(pending)
    pending = [...cleanupsInFlight.values()].filter((cleanup) => !awaited.has(cleanup))
  }
}

/** Mirrors the host-side adoption inside the distro. The old file is renamed first, so a concurrent pane finds nothing to merge; a failed append puts it back or leaves a .merging file the next run picks up. The append holds fish's own lock on the history file when flock exists, so fish's save cannot replace the file mid-append. */
export function wslFishHistoryAdoptionScript(worktreeHash: string): string {
  const legacy = `${legacyFishHistorySessionName(worktreeHash)}_history`
  const current = `${fishHistorySessionName(worktreeHash)}_history`
  return [
    'case "$XDG_DATA_HOME" in /*) ;; *) XDG_DATA_HOME="$HOME/.local/share" ;; esac',
    `dir="$XDG_DATA_HOME/fish"; legacy="$dir/${legacy}"; new="$dir/${current}"`,
    'append() { if [ -s "$new" ] && [ -n "$(tail -c1 "$new")" ]; then echo >> "$new"; fi; cat -- "$tmp" >> "$new"; }',
    'for old in "$legacy" "$legacy".merging-*; do',
    '  [ -f "$old" ] || continue',
    '  tmp="$old"',
    '  if [ "$old" = "$legacy" ]; then tmp="$legacy.merging-$$"; mv -- "$old" "$tmp" 2>/dev/null || continue; fi',
    '  if [ ! -e "$new" ]; then mv -n -- "$tmp" "$new" || true; continue; fi',
    '  if command -v flock >/dev/null 2>&1; then ( flock -x 9 && append ) 9>>"$new"; else append; fi',
    '  if [ $? -eq 0 ]; then rm -f -- "$tmp"; elif [ ! -e "$legacy" ]; then mv -n -- "$tmp" "$legacy"; fi',
    'done'
  ].join('\n')
}

const adoptionStarted = new Set<string>()

export function __resetWslFishHistoryAdoptions(): void {
  adoptionStarted.clear()
}

/** Once per distro and worktree per app run; the caller never waits on it. Failures only start a fresh history. */
export async function adoptLegacyWslFishHistory(
  distro: string,
  worktreeHash: string,
  run: typeof runWslProcess = runWslProcess
): Promise<void> {
  if (!distro.trim() || !/^[0-9a-f]{1,64}$/.test(worktreeHash)) {
    return
  }
  const key = `${distro}\0${worktreeHash}`
  if (adoptionStarted.has(key)) {
    return
  }
  adoptionStarted.add(key)
  try {
    await run({
      distro,
      loginPath: 'none',
      script: wslFishHistoryAdoptionScript(worktreeHash),
      timeoutMs: 5_000
    })
  } catch {
    // A fresh history starts under the new name.
  }
}
