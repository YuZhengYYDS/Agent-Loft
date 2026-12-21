import { SHELL_READY_MARKER_PREFIXES } from '../../../shared/shell/osc-wire-markers'

const isPrefixOfAnyMarker = (text: string): boolean =>
  SHELL_READY_MARKER_PREFIXES.some((prefix) => prefix.startsWith(text))

export type ShellReadyScanState = {
  matchPos: number
  heldBytes: string
}

export type ShellReadyScanResult = {
  output: string
  matched: boolean
  postMarkerBytesObserved: boolean
}

type ShellReadyBoundaryScanResult = ShellReadyScanResult & {
  postMarkerOutputIndex: number | null
}

export function createShellReadyScanState(): ShellReadyScanState {
  return { matchPos: 0, heldBytes: '' }
}

export function drainShellReadyHeldBytes(state: ShellReadyScanState): string {
  const heldBytes = state.heldBytes
  state.heldBytes = ''
  state.matchPos = 0
  return heldBytes
}

export function scanForShellReadyBoundary(
  state: ShellReadyScanState,
  data: string
): ShellReadyBoundaryScanResult {
  let output = ''

  for (let i = 0; i < data.length; i += 1) {
    const ch = data[i] as string
    const completePrefix = SHELL_READY_MARKER_PREFIXES.includes(state.heldBytes)
    if (completePrefix && ch === '\x07') {
      const remaining = data.slice(i + 1)
      state.heldBytes = ''
      state.matchPos = 0
      return {
        output: output + remaining,
        matched: true,
        postMarkerBytesObserved: remaining.length > 0,
        postMarkerOutputIndex: output.length
      }
    }
    if (!completePrefix && isPrefixOfAnyMarker(state.heldBytes + ch)) {
      state.heldBytes += ch
      state.matchPos = state.heldBytes.length
      continue
    }
    output += state.heldBytes
    state.heldBytes = ''
    state.matchPos = 0
    if (isPrefixOfAnyMarker(ch)) {
      state.heldBytes = ch
      state.matchPos = 1
    } else {
      output += ch
    }
  }

  return {
    output,
    matched: false,
    postMarkerBytesObserved: false,
    postMarkerOutputIndex: null
  }
}

export function scanForShellReady(state: ShellReadyScanState, data: string): ShellReadyScanResult {
  const { postMarkerOutputIndex: _, ...result } = scanForShellReadyBoundary(state, data)
  return result
}
