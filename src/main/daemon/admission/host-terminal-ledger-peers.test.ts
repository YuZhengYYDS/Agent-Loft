import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it } from 'vitest'
import { HostTerminalLedger } from './host-terminal-ledger'

const NO_WORK = { automaticInFlight: 0, automaticLive: 0, automaticAdmits: [] }
let root: string | null = null

afterEach(() => {
  if (root) {
    rmSync(root, { recursive: true, force: true })
  }
})

// A 1.7.x daemon on this machine publishes under the old ledger name; its terminals share the cap.
it('counts terminals another build published in the peer ledger, and never prunes that ledger', () => {
  root = mkdtempSync(join(tmpdir(), 'ledger-peers-'))
  const own = join(root, 'own')
  const peer = join(root, 'peer')
  mkdirSync(peer, { mode: 0o700 })
  const entry = (pid: number, terminals: number): string =>
    JSON.stringify({ schemaVersion: 1, pid, updatedAt: Date.now(), terminals })
  writeFileSync(join(peer, '111.json'), entry(111, 3), { mode: 0o600 })
  writeFileSync(join(peer, '222.json'), entry(222, 50), { mode: 0o600 })

  const ledger = new HostTerminalLedger({
    dir: own,
    peerDirs: [peer],
    maxTerminals: 4,
    pid: 999,
    isProcessAlive: (pid) => pid !== 222,
    createDir: (dir) => mkdirSync(dir, { recursive: true, mode: 0o700 }),
    log: () => {}
  })

  expect(ledger.tryReserve({ terminals: 0, ...NO_WORK })).toBe(true)
  expect(ledger.tryReserve({ terminals: 1, ...NO_WORK })).toBe(false)
  expect(readdirSync(peer).sort()).toEqual(['111.json', '222.json'])
  expect(readdirSync(own)).toEqual(['999.json'])
})
