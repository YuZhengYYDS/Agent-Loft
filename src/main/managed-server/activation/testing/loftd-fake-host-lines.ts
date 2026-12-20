// Answers the fake host gives for the instance lock and readiness reads.
import { BUILD_HASH } from '../loftd-activation-host-test-harness'

export function lockRecord(version: string) {
  return {
    pid: 1,
    startedAtMs: null,
    identity: 'uid-1000',
    version,
    acquiredAt: new Date(0).toISOString(),
    nonce: `nonce-${version}`
  }
}

export function readyLine(version: string): string {
  return JSON.stringify({
    type: 'orca_server_ready',
    schemaVersion: 1,
    runtimeId: 'r1',
    boundEndpoint: 'ws://127.0.0.1:7777',
    advertisedEndpoint: null,
    managedWslCliReconciliation: 'settled',
    pairing: { available: false, reason: 'disabled_by_operator', guidance: 'n/a' },
    health: {
      buildHash: BUILD_HASH,
      buildVersion: version,
      nodeVersion: '24.21.0',
      nodeAbi: '137',
      platform: 'linux',
      arch: 'x64',
      pid: 1,
      stopRequests: 1,
      terminalDaemon: {
        state: 'live',
        ownsFreshSessions: true,
        pid: 2,
        buildVersion: version,
        entryPath: '/x/daemon-entry.js',
        protocolVersion: 3,
        selfTest: { ok: true, coverage: 'pty-spawn', verdict: 'healthy', durationMs: 5 }
      }
    }
  })
}
