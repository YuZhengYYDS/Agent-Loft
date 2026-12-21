import { describe, expect, it } from 'vitest'
import { WslShellExitMarkerScanner } from '../../daemon/sessions/session-wsl-shell-exit-marker'
import {
  createWslGuestRootObserver,
  wslGuestRootMarkerCommand
} from '../../../shared/shell/wsl/wsl-guest-root-marker'
import { wslShellExitMarkerPrintf } from '../../../shared/shell/wsl/wsl-shell-exit-marker'
import { buildOmpPlanReviewAnswer } from '../../../shared/native-chat/input/questions/omp-plan-review-prompt'
import { getOmpPlanReviewHandlerSourceLines } from '../../pi/managed-extensions/agent-status/omp-plan-review-source'
import { SHELL_READY_MARKER_ESCAPED } from '../../providers/local-pty/local-pty-shell-ready-marker'
import { SHELL_STARTUP_IDENTITY_MARKER_BLOCK } from './shell-templates'
import { createShellReadyScanState, scanForShellReady } from './shell-ready-marker-scanner'
import {
  createShellStartupIdentityScanState,
  scanForShellStartupIdentity
} from './shell-startup-identity-scanner'

const ESC_777 = '\x1b]777;'

describe('OSC markers keep their pre-1.8.0 names readable', () => {
  it('reads the ready marker in both spellings, even split across chunks', () => {
    for (const name of ['loft-shell-ready', 'orca-shell-ready']) {
      const state = createShellReadyScanState()
      const marker = `${ESC_777}${name}\x07`
      expect(scanForShellReady(state, `a${marker.slice(0, 9)}`)).toMatchObject({
        output: 'a',
        matched: false
      })
      expect(scanForShellReady(state, `${marker.slice(9)}rest`)).toMatchObject({
        output: 'rest',
        matched: true
      })
    }
    expect(scanForShellReady(createShellReadyScanState(), `${ESC_777}other\x07`).matched).toBe(
      false
    )
  })

  it('reads the startup identity in both spellings', () => {
    for (const name of ['loft-shell-start:', 'orca-shell-start:']) {
      expect(
        scanForShellStartupIdentity(
          createShellStartupIdentityScanState(),
          `x${ESC_777}${name}42\x07y`
        )
      ).toEqual({ output: 'xy', shellPid: 42 })
    }
  })

  it('reads a WSL exit status and root marker in both spellings', () => {
    for (const name of ['loft-shell-exit:', 'orca-shell-exit:']) {
      const scanner = new WslShellExitMarkerScanner()
      scanner.observe(`bye\r\n${ESC_777}${name}3\x07`)
      expect(scanner.reportedStatus).toBe(3)
    }
    const uuid = '0bf61e42-8693-47b2-aabd-40e22e81b930'
    for (const name of ['loft-wsl-root:', 'orca-wsl-root:']) {
      const roots: unknown[] = []
      createWslGuestRootObserver((root) => roots.push(root))(`${ESC_777}${name}77:${uuid}:123\x07`)
      expect(roots).toEqual([{ pid: 77, startTime: `${uuid}:123` }])
    }
  })

  it('prints the new name locally and keeps the old one for WSL guests and agent extensions', () => {
    expect(SHELL_READY_MARKER_ESCAPED).toBe('\\033]777;loft-shell-ready\\007')
    expect(SHELL_STARTUP_IDENTITY_MARKER_BLOCK).toContain('777;loft-shell-start:%s')
    expect(wslShellExitMarkerPrintf('1')).toContain('777;orca-shell-exit:%s')
    expect(wslGuestRootMarkerCommand()).toContain('777;orca-wsl-root:%s')
    expect(buildOmpPlanReviewAnswer('r1', 'keep')).toBe('\x1b]7503;orca-plan-review;r1;keep\x07')
    const extension = getOmpPlanReviewHandlerSourceLines().join('\n')
    expect(extension).toContain('7503;orca-plan-review;')
    expect(extension).toContain('7503;loft-plan-review;')
  })
})
