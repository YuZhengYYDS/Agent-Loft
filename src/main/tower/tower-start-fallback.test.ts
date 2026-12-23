import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { TOWER_SCHEMA_VERSION } from '../../shared/tower/tower-state-contract'
import { emptyTowerState } from '../../shared/tower/tower-state-reducer'
import { TowerService } from './tower-service'
import { createTowerStateFile } from './tower-state-file'

// The Office group is kept whole while the tower stands on the empty state a file it could not use
// gave: the service says so until it saves a real change.

const dirs: string[] = []
afterEach(() => {
  for (const dir of dirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true })
  }
})

async function open(contents: string | null) {
  const dir = mkdtempSync(join(tmpdir(), 'tower-fallback-'))
  dirs.push(dir)
  const path = join(dir, 'tower-state.json')
  if (contents !== null) {
    writeFileSync(path, contents)
  }
  const storage = createTowerStateFile(path, { log: () => undefined })
  const state = await storage.load()
  return new TowerService(state, {
    storage,
    broadcast: () => undefined,
    startedFromFallback: storage.loadedFallback()
  })
}

describe('a tower started from its fallback state', () => {
  const saved = JSON.stringify({ ...emptyTowerState(), revision: 4 })
  for (const [label, contents] of [
    ['missing', null],
    ['empty', ''],
    ['corrupt', '{"schemaVersion":1,'],
    ['newer', JSON.stringify({ ...emptyTowerState(), schemaVersion: TOWER_SCHEMA_VERSION + 1 })]
  ] as const) {
    it(`says so for a ${label} file until a change is saved`, async () => {
      const tower = await open(contents)
      expect(tower.startedFromFallback()).toBe(true)
      // A listing that changes nothing is not a saved change.
      await tower.apply({
        type: 'sync-bots',
        listing: { hostId: 'local', complete: false, readAt: 1, bots: [] }
      })
      expect(tower.startedFromFallback()).toBe(true)
      await tower.apply({
        type: 'add-bot',
        requestId: 'r1',
        hostId: 'local',
        botId: 'b1',
        name: 'Ada'
      })
      expect(tower.startedFromFallback()).toBe(false)
    })
  }

  it('is not said of a saved office, even an empty one', async () => {
    expect((await open(saved)).startedFromFallback()).toBe(false)
  })
})
