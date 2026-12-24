import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { BotGroup } from '../../shared/bots/bot-group'
import { TOWER_SCHEMA_VERSION, type TowerIntent } from '../../shared/tower/tower-state-contract'
import { emptyTowerState } from '../../shared/tower/tower-state-reducer'
import { OfficeGroupSync } from './office-group-sync'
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

const DIRECTORY = Symbol('a directory in place of the file')

async function open(contents: string | null | typeof DIRECTORY) {
  const dir = mkdtempSync(join(tmpdir(), 'tower-fallback-'))
  dirs.push(dir)
  const path = join(dir, 'tower-state.json')
  if (contents === DIRECTORY) {
    mkdirSync(join(path, 'inside'), { recursive: true })
  } else if (contents !== null) {
    writeFileSync(path, contents)
  }
  const storage = createTowerStateFile(path, { log: () => undefined })
  const state = await storage.load()
  const tower = new TowerService(state, {
    storage,
    broadcast: () => undefined,
    log: () => undefined,
    startedFromFallback: storage.loadedFallback(),
    startedFromUnreadable: storage.loadedUnreadable()
  })
  return { tower, dir, path }
}

/** The Office group a previous run left: a and b in the chat, a replying, as the office had it. */
function officeOf(tower: TowerService) {
  let group: BotGroup = {
    id: 'office',
    name: 'Office',
    hostId: 'local',
    revision: 4,
    folder: 'group-office',
    folderWorkspaceId: 'w',
    createdAt: 0,
    members: [
      { botId: 'a', sessionId: 's-a' },
      { botId: 'b', sessionId: 's-b' }
    ],
    replyMode: { kind: 'bot', botId: 'a' },
    managedBy: 'office'
  }
  const writes: number[] = []
  const sync = new OfficeGroupSync({
    towerState: () => tower.getState(),
    towerFromFallback: () => tower.startedFromFallback(),
    localBotIds: () => new Set(['a', 'b', 'c']),
    groups: () => [group],
    log: () => undefined,
    apply: async (plan) => {
      if (plan.kind === 'update') {
        writes.push(plan.revision)
        group = {
          ...group,
          revision: group.revision + 1,
          members: plan.botIds.map((botId) => ({ botId, sessionId: `s-${botId}` })),
          replyMode: plan.replyMode
        }
      }
    }
  })
  tower.onChanged(() => void sync.request())
  return { sync, writes, group: () => group }
}

const LISTING = {
  hostId: 'local',
  complete: true,
  readAt: 5,
  bots: ['a', 'b', 'c'].map((botId) => ({ botId, name: botId.toUpperCase(), createdAt: 1 }))
}
const AUTOMATIC: TowerIntent = { type: 'sync-bots', listing: LISTING }
const BY_OWNER: TowerIntent = { type: 'sync-bots', listing: LISTING, byOwner: true }
const CORRUPT = '{"schemaVersion":1,'
const NEWER = JSON.stringify({ ...emptyTowerState(), schemaVersion: TOWER_SCHEMA_VERSION + 1 })

describe('a tower started from its fallback state', () => {
  const saved = JSON.stringify({ ...emptyTowerState(), revision: 4 })
  for (const [label, contents] of [
    ['missing', null],
    ['empty', ''],
    ['corrupt', CORRUPT],
    ['newer', NEWER]
  ] as const) {
    it(`says so for a ${label} file until a change is saved`, async () => {
      const { tower } = await open(contents)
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
    expect((await open(saved)).tower.startedFromFallback()).toBe(false)
  })
})

describe('a sync the owner did not ask for', () => {
  for (const [label, contents] of [
    ['corrupt', CORRUPT],
    ['newer', NEWER]
  ] as const) {
    it(`leaves a ${label} file and the Office group as they are`, async () => {
      const { tower, dir, path } = await open(contents)
      const office = officeOf(tower)
      const before = office.group()

      const result = await tower.apply(AUTOMATIC)
      await office.sync.request()

      expect(result).toMatchObject({ changed: false, error: 'held' })
      expect(tower.getState()).toEqual(emptyTowerState())
      expect(tower.startedFromFallback()).toBe(true)
      expect(readdirSync(dir)).toEqual(['tower-state.json'])
      expect(readFileSync(path, 'utf8')).toBe(contents)
      expect(office.writes).toEqual([])
      expect(office.group()).toBe(before)
    })
  }

  it('fills an office whose file is missing, and the Office group follows in one write', async () => {
    const { tower, path } = await open(null)
    const office = officeOf(tower)

    const result = await tower.apply(AUTOMATIC)
    await office.sync.request()

    expect(result).toMatchObject({ changed: true, error: null })
    expect(JSON.parse(readFileSync(path, 'utf8')).revision).toBe(1)
    expect(office.writes).toEqual([4])
    expect(office.group().members.map((member) => member.botId)).toHaveLength(3)
  })

  it('gives way to the owner, who replaces a corrupt file after one backup of it', async () => {
    const { tower, dir, path } = await open(CORRUPT)
    const office = officeOf(tower)
    await tower.apply(AUTOMATIC)

    const result = await tower.apply(BY_OWNER)
    await office.sync.request()

    expect(result).toMatchObject({ changed: true, error: null })
    const backups = readdirSync(dir).filter((name) => name !== 'tower-state.json')
    expect(backups).toHaveLength(1)
    expect(backups[0]).toMatch(/^tower-state\.json\.unreadable-\d{8}T\d{9}Z$/)
    expect(readFileSync(join(dir, backups[0]), 'utf8')).toBe(CORRUPT)
    expect(JSON.parse(readFileSync(path, 'utf8')).members).toHaveLength(3)
    expect(office.writes).toEqual([4])

    // Now a saved office: the automatic sync is no longer held.
    expect((await tower.apply({ ...AUTOMATIC, listing: { ...LISTING, readAt: 6 } })).error).toBe(
      null
    )
  })

  it('moves a directory in place of the file aside for the owner and saves', async () => {
    const { tower, dir, path } = await open(DIRECTORY)
    expect((await tower.apply(AUTOMATIC)).error).toBe('held')

    expect(await tower.apply(BY_OWNER)).toMatchObject({ changed: true, error: null })
    const moved = readdirSync(dir).filter((name) => name !== 'tower-state.json')
    expect(moved).toHaveLength(1)
    expect(moved[0]).toMatch(/^tower-state\.json\.unreadable-\d{8}T\d{9}Z$/)
    expect(readdirSync(join(dir, moved[0]))).toEqual(['inside'])
    expect(statSync(path).isFile()).toBe(true)
    expect(JSON.parse(readFileSync(path, 'utf8')).members).toHaveLength(3)
    expect((await tower.apply({ ...AUTOMATIC, listing: { ...LISTING, readAt: 6 } })).error).toBe(
      null
    )
  })
})
