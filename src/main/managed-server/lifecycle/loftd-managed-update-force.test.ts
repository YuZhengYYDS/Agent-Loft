import { describe, expect, it } from 'vitest'
import type { LoftdTerminalCensus } from '../../../shared/remote-runtime/loftd-lifecycle/loftd-terminal-census'
import { emptyLoftdActivationRecord } from '../activation/loftd-activation-record'
import { CURRENT_LOFTD_DAEMON_PROTOCOL } from '../activation/loftd-daemon-protocol-crossing'
import { planLoftdUpdate } from '../activation/loftd-update-plan'
import { managedLoftdUpdateForce } from './loftd-managed-update-decision'

// What a released orcad answers when its daemon never started: no session or in-process count.
const OLDER_SERVER_UNCOUNTED: LoftdTerminalCensus = {
  liveSessions: null,
  startedSinceActivation: null,
  daemonProtocolVersion: null,
  answered: true
}

function planWith(force: ReturnType<typeof managedLoftdUpdateForce>) {
  return planLoftdUpdate({
    record: { ...emptyLoftdActivationRecord(), active: 'v1' },
    candidateVersion: 'v2',
    census: OLDER_SERVER_UNCOUNTED,
    candidateDaemonProtocol: CURRENT_LOFTD_DAEMON_PROTOCOL,
    // The candidate proved no daemon alive: the only terminals left run inside orcad.
    hostDaemonProtocols: [],
    force
  })
}

describe('managedLoftdUpdateForce', () => {
  it('keeps a bare force (CLI --force) deferring over an uncounted census', () => {
    const force = managedLoftdUpdateForce({ force: true })
    expect(force).toBe('live-terminals')
    expect(planWith(force)).toMatchObject({ action: 'defer', forceable: true })
  })

  it('lets a confirmed force (CLI --force --yes) pass once no daemon is alive', () => {
    const force = managedLoftdUpdateForce({ force: true, endInProcessTerminals: true })
    expect(force).toBe(true)
    expect(planWith(force)).toMatchObject({ action: 'proceed', preservesLiveDaemon: false })
  })

  it('ignores the confirmation without force', () => {
    expect(managedLoftdUpdateForce({ force: false, endInProcessTerminals: true })).toBe(false)
    expect(managedLoftdUpdateForce({ endInProcessTerminals: true })).toBeUndefined()
  })

  it('keeps the desktop Update anyway levels', () => {
    expect(
      managedLoftdUpdateForce({
        force: true,
        pastLiveTerminals: { incumbentVersion: 'v1', uncounted: true }
      })
    ).toBe(true)
    expect(managedLoftdUpdateForce({ pastLiveTerminals: { incumbentVersion: 'v1' } })).toBe(
      'live-terminals'
    )
  })
})
