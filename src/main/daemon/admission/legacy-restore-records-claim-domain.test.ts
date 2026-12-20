import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import {
  canonicalizeAgentSessionIdentity,
  createEphemeralAgentSessionClaimSigner
} from '../../runtime/agent-session/ownership/agent-session-claim-identity'
import { LegacyRestoreRecords } from './legacy-restore-records'

let dir: string
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'restore-claim-domain-'))
})
afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
})

it('a 1.8.0 start of a session clears the refused restore a 1.7.x daemon recorded for it', () => {
  const signer = createEphemeralAgentSessionClaimSigner('authority')
  const args = {
    namespace: {
      machine: 'native:darwin',
      principal: 'uid:1',
      container: 'native',
      providerRoot: 'p'
    },
    identity: canonicalizeAgentSessionIdentity('claude', {
      key: 'session_id',
      id: '0f8fad5b-d9cb-469f-a165-70867728950e'
    }),
    canonicalWorktreeId: 'wt'
  }
  const legacy = signer.createClaim({ ...args, naming: 'legacy' })
  const current = signer.createClaim(args)
  expect(current.identityDigest).not.toBe(legacy.identityDigest)
  expect(current.legacyIdentityDigest).toBe(legacy.identityDigest)

  const path = join(dir, 'records.json')
  const refusedAt = Date.now()
  const base = { agent: 'claude', cwd: '/w', worktreeId: 'wt', command: null }
  writeFileSync(
    path,
    JSON.stringify({
      records: [
        {
          ...base,
          sessionId: 's1',
          reason: 'pressure',
          refusedAt,
          identityDigest: legacy.identityDigest
        }
      ]
    })
  )
  const records = new LegacyRestoreRecords(path, { log: () => {} })
  records.clearStarted({
    ...base,
    sessionId: 's2',
    identityDigest: current.identityDigest,
    legacyIdentityDigest: current.legacyIdentityDigest ?? null
  })
  expect(records.list()).toEqual([])
})
