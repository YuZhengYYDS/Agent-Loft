import { describe, expect, it } from 'vitest'
import { BotFailureError } from '../../shared/bots/bot-failure-copy'
import type { BotGroup } from '../../shared/bots/bot-group'
import { applyTowerIntent, emptyTowerState } from '../../shared/tower/tower-state-reducer'
import type { TowerIntent, TowerState } from '../../shared/tower/tower-state-contract'
import type { BotControllerDependencies } from '../bots/bot-controller'
import { deleteStoredBot, isBotDeleting } from '../bots/bot-delete'
import { botsThatCouldNotStart, noteBotsThatCouldNotStart } from '../bots/bot-group-start-failures'
import { wantedOfficeGroup } from './office-group-plan'
import { OfficeGroupSync } from './office-group-sync'

/** A tower, a bot list and a group store that checks revisions as `updateBotGroup` does, each write
 *  taking a turn of the event loop so other changes can land in between. */
function world(
  botIds: string[],
  options: { fallback?: boolean; seeded?: boolean; inOffice?: string[] } = {}
) {
  let n = 0
  let tower: TowerState = emptyTowerState()
  let fallback = options.fallback ?? false
  const intent = (change: TowerIntent) => {
    const result = applyTowerIntent(tower, change, { now: 1, newId: () => `m${++n}` })
    tower = result.state
    // As TowerService: the first saved change makes the tower the office as saved.
    if (result.changed) {
      fallback = false
    }
  }
  const memberOf = (botId: string) =>
    tower.members.find((m) => m.source.kind === 'bot' && m.source.botId === botId)!.memberId
  if (!options.fallback) {
    for (const botId of options.inOffice ?? botIds) {
      intent({ type: 'add-bot', requestId: `add-${botId}`, hostId: 'local', botId, name: botId })
    }
  }
  const bots = new Set(botIds)
  let groups: BotGroup[] = []
  const writes: string[] = []
  const started: string[] = []
  const replies: string[] = []
  const logs: string[] = []
  const attempts: string[] = []
  /** Bots whose agent cannot start: a write that would start one fails, naming them as the real
   *  `startMembers` does. */
  const broken = new Set<string>()
  /** Members a failing write also names, as a start error could. */
  const blamed = new Set<string>()
  const tick = () => new Promise((resolve) => setTimeout(resolve, 0))
  const roomOf = (ids: string[], before: BotGroup['members'] = []) =>
    ids.map((botId) => {
      const kept = before.find((m) => m.botId === botId)
      if (!kept) {
        started.push(botId)
      }
      return kept ?? { botId, sessionId: `s-${botId}-${started.length}` }
    })
  const noteReply = (group: BotGroup) =>
    replies.push(group.replyMode.kind === 'bot' ? group.replyMode.botId : group.replyMode.kind)
  const sync = new OfficeGroupSync({
    towerState: () => tower,
    towerFromFallback: () => fallback,
    localBotIds: () => bots,
    deleting: isBotDeleting,
    groups: () => groups,
    log: (message) => logs.push(message),
    couldNotStart: botsThatCouldNotStart,
    apply: async (plan) => {
      attempts.push(plan.kind)
      await tick()
      const members = groups.find((g) => g.id === 'office')?.members ?? []
      const failing = plan.botIds.filter(
        (botId) => broken.has(botId) && !members.some((m) => m.botId === botId)
      )
      if (failing.length > 0) {
        const error = new Error(`${failing[0]} couldn't start`)
        noteBotsThatCouldNotStart(
          error,
          new Map([...failing, ...blamed].map((botId) => [botId, error]))
        )
        throw error
      }
      writes.push(plan.kind)
      if (plan.kind === 'create') {
        const group: BotGroup = {
          id: 'office',
          name: 'Office',
          hostId: 'local',
          revision: 1,
          folder: 'group-office',
          folderWorkspaceId: 'w',
          createdAt: 0,
          members: roomOf(plan.botIds),
          replyMode: plan.replyMode,
          managedBy: 'office'
        }
        groups = [...groups, group]
        noteReply(group)
        return
      }
      const group = groups.find((g) => g.id === plan.groupId)!
      if (group.revision !== plan.revision) {
        throw new BotFailureError('groupChanged')
      }
      const next: BotGroup = {
        ...group,
        name: plan.name,
        revision: group.revision + 1,
        members: roomOf(plan.botIds, group.members),
        replyMode: plan.replyMode
      }
      groups = groups.map((g) => (g === group ? next : g))
      noteReply(next)
    }
  })
  if (options.seeded) {
    // The Office as a previous run left it: every bot a member, the first one replying.
    groups = [
      {
        id: 'office',
        name: 'Office',
        hostId: 'local',
        revision: 9,
        folder: 'group-office',
        folderWorkspaceId: 'w',
        createdAt: 0,
        members: botIds.map((botId) => ({ botId, sessionId: `old-${botId}` })),
        replyMode: { kind: 'bot', botId: botIds[0] },
        managedBy: 'office'
      }
    ]
  }
  /** What `removeBotFromGroups` does when a bot is deleted: it leaves every room. */
  const leave = (botId: string) => {
    groups = groups.map((g) => {
      const members = g.members.filter((m) => m.botId !== botId)
      const replyMode =
        g.replyMode.kind === 'bot' && g.replyMode.botId === botId
          ? { kind: 'mentions' as const }
          : g.replyMode
      const next = { ...g, revision: g.revision + 1, members, replyMode }
      noteReply(next)
      return next
    })
  }
  const deleteBot = (botId: string) => {
    bots.delete(botId)
    leave(botId)
  }
  const office = () => {
    const group = groups.find((g) => g.managedBy === 'office')
    return group && { botIds: group.members.map((m) => m.botId), replyMode: group.replyMode }
  }
  return {
    sync,
    writes,
    started,
    replies,
    logs,
    attempts,
    broken,
    blamed,
    office,
    leave,
    deleteBot,
    bots,
    wanted: () => wantedOfficeGroup(tower, bots),
    add: (botId: string) =>
      intent({ type: 'add-bot', requestId: `add-${++n}`, hostId: 'local', botId, name: botId }),
    remove: (botId: string) =>
      intent({ type: 'remove', requestId: `rm-${++n}`, memberId: memberOf(botId) }),
    setCommander: (botId: string) =>
      intent({ type: 'set-commander', requestId: `c-${++n}`, memberId: memberOf(botId) }),
    group: () => groups.find((g) => g.managedBy === 'office'),
    groups: () => groups
  }
}

/** The real delete, its group step being `leave` and the record step taking the bot off the list;
 *  the sync runs between them, as the group change notice makes it do. */
async function deleteThroughController(office: ReturnType<typeof world>, botId: string) {
  const bot = { id: botId, folder: botId, folderWorkspaceId: `ws-${botId}` }
  const store = {
    getBots: () => [...office.bots].map((id) => (id === botId ? bot : { id })),
    saveBot: () => undefined,
    removeBot: () => office.bots.delete(botId),
    getProjectGroups: () => [],
    createProjectGroup: () => undefined,
    getFolderWorkspaces: () => [],
    updateFolderWorkspace: () => undefined
  }
  const deps = {
    getStore: () => store,
    botsRoot: () => '/bots',
    deleteBotAutomations: async () => undefined,
    leaveBotGroups: async (id: string) => {
      office.leave(id)
      await office.sync.request()
    },
    notifyBotsWritten: () => undefined
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: a delete without its folder reads only these.
  await deleteStoredBot(deps as unknown as BotControllerDependencies, { botId }, false)
  await office.sync.request()
}

describe('the Office group sync', () => {
  it('writes nothing once the group equals the office', async () => {
    const office = world(['a', 'b'])
    await office.sync.request()
    expect(office.writes).toEqual(['create'])
    await office.sync.request()
    await office.sync.request()
    expect(office.writes).toEqual(['create'])
    expect(await office.sync.reconcileOnce()).toBe('none')
  })

  it('ends equal to the office when a tower change and a group change land mid-write', async () => {
    const office = world(['a', 'b', 'c'])
    await office.sync.request()
    office.setCommander('b')
    const pass = office.sync.request()
    // While that write waits: the commander changes again and a member's bot is deleted.
    office.setCommander('c')
    void office.sync.request()
    office.deleteBot('a')
    void office.sync.request()
    await pass
    await office.sync.request()

    expect(office.office()).toEqual(office.wanted())
    expect(office.office()).toEqual({
      botIds: ['c', 'b'],
      replyMode: { kind: 'bot', botId: 'c' }
    })
    expect(office.groups().filter((g) => g.managedBy === 'office')).toHaveLength(1)
    const settled = office.writes.length
    await office.sync.request()
    expect(office.writes).toHaveLength(settled)
  })
})

describe('an office that could not be read', () => {
  it('keeps an existing Office group whole and says so once, until the tower saves a change', async () => {
    // Missing, empty, corrupt and newer files all start the tower from the same fallback state.
    const office = world(['a', 'b', 'c', 'd'], { fallback: true, seeded: true })
    const before = office.group()
    await office.sync.request()
    await office.sync.request()
    expect(office.writes).toEqual([])
    expect(office.group()).toBe(before)
    expect(office.logs).toEqual([
      '[office] the pixel office state could not be read; keeping the Office group as it is'
    ])

    // The owner adds someone: that office is now the truth.
    office.add('b')
    await office.sync.request()
    expect(office.writes).toEqual(['update'])
    expect(office.office()).toEqual({ botIds: ['b'], replyMode: { kind: 'mentions' } })
  })

  it('makes no group from a fallback office with no group yet', async () => {
    const office = world(['a'], { fallback: true })
    await office.sync.request()
    expect(office.groups()).toEqual([])
    expect(office.logs).toEqual([])
  })

  it('empties the group when the owner really emptied a readable office', async () => {
    const office = world(['a', 'b'])
    await office.sync.request()
    office.remove('a')
    office.remove('b')
    await office.sync.request()
    expect(office.office()).toEqual({ botIds: [], replyMode: { kind: 'mentions' } })
  })
})

describe('deleting an Office bot', () => {
  for (const [label, botId, reply] of [
    ['a member', 'c', 'a'],
    ['the commander', 'a', 'mentions']
  ] as const) {
    it(`leaves ${label} out in one write, with no new session and no replier on the way`, async () => {
      const office = world(['a', 'b', 'c'])
      office.setCommander('a')
      await office.sync.request()
      const revision = office.group()!.revision
      const replies = office.replies.length
      const started = office.started.length

      await deleteThroughController(office, botId)

      expect(office.group()!.revision).toBe(revision + 1)
      expect(office.office()?.botIds).not.toContain(botId)
      expect(office.started).toHaveLength(started)
      expect(office.replies.slice(replies)).toEqual([reply])
      expect(isBotDeleting(botId)).toBe(false)
    })
  }
})

describe('an Office bot that cannot start', () => {
  /** An Office of a, b and c with a replying, the other bots on this computer but not in the office. */
  async function settled(botIds: string[]) {
    const office = world(botIds, { inOffice: ['a', 'b', 'c'] })
    office.setCommander('a')
    await office.sync.request()
    return { office, revision: () => office.group()!.revision - 1 }
  }

  it('does not hold back a new commander, other joiners or a removal', async () => {
    const { office, revision } = await settled(['a', 'b', 'c', 'd', 'x'])
    office.broken.add('x')
    office.add('x')
    office.add('d')
    office.remove('c')
    office.setCommander('b')
    await office.sync.request()

    expect(office.office()).toEqual({
      botIds: ['b', 'a', 'd'],
      replyMode: { kind: 'bot', botId: 'b' }
    })
    expect(revision()).toBe(1)
    expect(office.logs).toEqual([
      "[office] left out of the Office group until they can start: x (Error: x couldn't start)"
    ])
  })

  it('leaves out every bot that cannot start, and only those', async () => {
    const { office, revision } = await settled(['a', 'b', 'c', 'd', 'x', 'y'])
    office.broken.add('x')
    office.broken.add('y')
    office.add('x')
    office.add('d')
    office.add('y')
    await office.sync.request()

    expect(office.office()?.botIds).toEqual(['a', 'b', 'c', 'd'])
    expect(revision()).toBe(1)
    expect(office.logs).toHaveLength(1)
    expect(office.logs[0]).toContain('x (')
    expect(office.logs[0]).toContain('y (')
  })

  it('replies by mentions while the commander cannot start, then by the commander once it joins', async () => {
    const { office, revision } = await settled(['a', 'b', 'c', 'x'])
    office.broken.add('x')
    office.add('x')
    office.setCommander('x')
    await office.sync.request()
    expect(office.office()).toEqual({ botIds: ['a', 'b', 'c'], replyMode: { kind: 'mentions' } })
    expect(revision()).toBe(1)

    // Its agent is installed; any later change tries it again.
    office.broken.delete('x')
    await office.sync.request()
    expect(office.office()).toEqual({
      botIds: ['x', 'a', 'b', 'c'],
      replyMode: { kind: 'bot', botId: 'x' }
    })
    expect(revision()).toBe(2)
  })

  it('tries a held-out bot again on each request, writing and logging nothing while it still fails', async () => {
    const { office, revision } = await settled(['a', 'b', 'c', 'x'])
    office.broken.add('x')
    office.add('x')
    await office.sync.request()
    const attempts = office.attempts.length

    await office.sync.request()
    await office.sync.request()
    expect(office.attempts).toHaveLength(attempts + 2)
    expect(revision()).toBe(0)
    expect(office.logs).toHaveLength(1)

    office.broken.delete('x')
    await office.sync.request()
    expect(office.office()?.botIds).toEqual(['a', 'b', 'c', 'x'])
    expect(revision()).toBe(1)
  })

  it('never holds out a bot that is already a member', async () => {
    const { office, revision } = await settled(['a', 'b', 'c', 'x'])
    office.broken.add('x')
    office.blamed.add('b')
    office.add('x')
    office.setCommander('b')
    await office.sync.request()

    expect(office.office()).toEqual({
      botIds: ['b', 'a', 'c'],
      replyMode: { kind: 'bot', botId: 'b' }
    })
    expect(revision()).toBe(1)
    expect(office.logs.join()).not.toContain('b (')
  })

  it('still makes each change in one write when every bot starts', async () => {
    const { office, revision } = await settled(['a', 'b', 'c', 'd'])
    const attempts = office.attempts.length
    office.add('d')
    office.setCommander('d')
    await office.sync.request()
    expect(office.office()).toEqual({
      botIds: ['d', 'a', 'b', 'c'],
      replyMode: { kind: 'bot', botId: 'd' }
    })
    expect(office.attempts).toHaveLength(attempts + 1)
    expect(revision()).toBe(1)
    expect(office.logs).toEqual([])
  })
})
