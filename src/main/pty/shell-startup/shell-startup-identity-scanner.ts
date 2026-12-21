import { SHELL_START_MARKER_PREFIXES } from '../../../shared/shell/osc-wire-markers'

const markerPrefixOf = (candidate: string): string | undefined =>
  SHELL_START_MARKER_PREFIXES.find((prefix) => candidate.startsWith(prefix))
const POSSIBLE_PID_SUFFIX = /^\d{0,20}$/

export type ShellStartupIdentityScanState = {
  heldBytes: string
}

export type ShellStartupIdentityScanResult = {
  output: string
  shellPid: number | null
}

export function createShellStartupIdentityScanState(): ShellStartupIdentityScanState {
  return { heldBytes: '' }
}

export function drainShellStartupIdentityHeldBytes(state: ShellStartupIdentityScanState): string {
  const heldBytes = state.heldBytes
  state.heldBytes = ''
  return heldBytes
}

function isPossibleMarker(candidate: string): boolean {
  const prefix = markerPrefixOf(candidate)
  if (!prefix) {
    return SHELL_START_MARKER_PREFIXES.some((known) => known.startsWith(candidate))
  }
  return POSSIBLE_PID_SUFFIX.test(candidate.slice(prefix.length))
}

export function scanForShellStartupIdentity(
  state: ShellStartupIdentityScanState,
  data: string
): ShellStartupIdentityScanResult {
  let pending = state.heldBytes + data
  let output = ''
  state.heldBytes = ''

  while (pending.length > 0) {
    const start = pending.indexOf('\x1b')
    if (start === -1) {
      output += pending
      break
    }
    output += pending.slice(0, start)
    const candidate = pending.slice(start)
    if (isPossibleMarker(candidate)) {
      state.heldBytes = candidate
      break
    }
    const prefix = markerPrefixOf(candidate)
    if (prefix) {
      const suffix = candidate.slice(prefix.length)
      const terminator = suffix.indexOf('\x07')
      const pidText = terminator === -1 ? '' : suffix.slice(0, terminator)
      if (/^\d+$/.test(pidText)) {
        const shellPid = Number(pidText)
        const markerLength = prefix.length + terminator + 1
        return {
          output: output + candidate.slice(markerLength),
          shellPid: Number.isSafeInteger(shellPid) && shellPid > 0 ? shellPid : null
        }
      }
    }
    output += candidate[0]
    pending = candidate.slice(1)
  }

  return { output, shellPid: null }
}
