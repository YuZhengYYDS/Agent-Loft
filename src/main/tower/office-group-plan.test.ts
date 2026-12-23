import { describe, expect, it } from 'vitest'
import type { BotGroup } from '../../shared/bots/bot-group'
import { applyTowerIntent, emptyTowerState } from '../../shared/tower/tower-state-reducer'
import type { TowerIntent, TowerState } from '../../shared/tower/tower-state-contract'
import { findOfficeGroup, planOfficeGroup, wantedOfficeGroup } from './office-group-plan'

/** The office as the owner's real intents leave it; every bot named here is on this computer. */
function office() {
  let n = 0
  let state: TowerState = emptyTowerState()
  const env = { now: 1, newId: () => `m${++n}` }
  const run = (intent: TowerIntent) => {
    const result = applyTowerIntent(state, intent, env)
    state = result.state
    return result.memberId ?? ''
  }
  const memberOf = (botId: string) =>
    state.members.find((m) => m.source.kind === 'bot' && m.source.botId === botId)!.memberId
  return {
    state: () => state,
    add: (botId: string, hostId = 'local') =>
      run({ type: 'add-bot', requestId: `add-${++n}`, hostId, botId, name: botId }),
    remove: (botId: string) =>
      run({ type: 'remove', requestId: `rm-${++n}`, memberId: memberOf(botId) }),
    commander: (botId: string | null) =>
      run({
        type: 'set-commander',
        requestId: `cmd-${++n}`,
        memberId: botId === null ? null : memberOf(botId)
      }),
    /** A complete local listing: a bot missing from it retires. */
    list: (...botIds: string[]) =>
      run({
        type: 'sync-bots',
        listing: {
          hostId: 'local',
          complete: true,
          readAt: ++n,
          bots: botIds.map((botId, index) => ({ botId, name: botId, createdAt: index }))
        }
      })
  }
}

const ids = (...botIds: string[]) => new Set(botIds)

/** The group as `updateBotGroup` would leave it after applying `plan`. */
function applied(
  group: BotGroup | null,
  plan: ReturnType<typeof planOfficeGroup>
): BotGroup | null {
  if (plan.kind === 'none') {
    return group
  }
  const base: BotGroup = group ?? {
    id: 'office',
    name: 'Office',
    hostId: 'local',
    revision: 0,
    folder: 'group-office',
    folderWorkspaceId: 'w',
    createdAt: 0,
    members: [],
    replyMode: { kind: 'mentions' },
    managedBy: 'office'
  }
  return {
    ...base,
    revision: base.revision + 1,
    members: plan.botIds.map((botId) => ({ botId, sessionId: `s-${botId}` })),
    replyMode: plan.replyMode
  }
}

describe('the Office group wanted from the pixel office', () => {
  it('follows add, remove, retire and the commander, and stops once applied', () => {
    const tower = office()
    const local = ids('a', 'b', 'c')
    let group: BotGroup | null = null
    const step = (bots = local) => {
      const plan = planOfficeGroup(wantedOfficeGroup(tower.state(), bots), group)
      group = applied(group, plan)
      // Converged: the same inputs again change nothing.
      expect(planOfficeGroup(wantedOfficeGroup(tower.state(), bots), group)).toEqual({
        kind: 'none'
      })
      return {
        kind: plan.kind,
        members: group?.members.map((m) => m.botId),
        reply: group?.replyMode
      }
    }

    // Empty office: no group, as its home needs a member's agent.
    expect(step()).toEqual({ kind: 'none', members: undefined, reply: undefined })

    tower.add('a')
    expect(step()).toEqual({ kind: 'create', members: ['a'], reply: { kind: 'mentions' } })
    tower.add('b')
    tower.add('c')
    expect(step()).toMatchObject({ kind: 'update', members: ['a', 'b', 'c'] })

    tower.commander('c')
    expect(step()).toEqual({
      kind: 'update',
      members: ['c', 'a', 'b'],
      reply: { kind: 'bot', botId: 'c' }
    })

    tower.commander('b')
    expect(step()).toEqual({
      kind: 'update',
      members: ['b', 'a', 'c'],
      reply: { kind: 'bot', botId: 'b' }
    })

    // Removing the commander leaves the office without one.
    tower.remove('b')
    expect(step()).toEqual({ kind: 'update', members: ['a', 'c'], reply: { kind: 'mentions' } })

    // A deleted bot leaves at once, before the office retires it, and stays out after.
    tower.commander('a')
    expect(step(ids('b', 'c'))).toEqual({
      kind: 'update',
      members: ['c'],
      reply: { kind: 'mentions' }
    })
    tower.list('b', 'c')
    expect(step(ids('b', 'c'))).toEqual({
      kind: 'none',
      members: ['c'],
      reply: { kind: 'mentions' }
    })

    // The last person leaving empties the group; it is kept.
    tower.remove('c')
    expect(step(ids('b', 'c'))).toEqual({
      kind: 'update',
      members: [],
      reply: { kind: 'mentions' }
    })
  })

  it('keeps the commander and the lowest employee numbers within 32 local bots', () => {
    const tower = office()
    const all = Array.from({ length: 40 }, (_, i) => `bot-${i + 1}`)
    all.forEach((botId) => tower.add(botId))
    tower.commander('bot-40')
    const wanted = wantedOfficeGroup(tower.state(), new Set(all))
    expect(wanted.botIds).toEqual(['bot-40', ...all.slice(0, 31)])
    expect(wanted.replyMode).toEqual({ kind: 'bot', botId: 'bot-40' })
  })

  it('leaves out remote bots, session people and a remote commander', () => {
    const tower = office()
    tower.add('a')
    tower.add('far', 'paired-host')
    tower.commander('far')
    const state = tower.state()
    const withSession: TowerState = {
      ...state,
      members: [
        ...state.members,
        {
          ...state.members[0],
          memberId: 'session-1',
          employeeNo: 99,
          source: {
            kind: 'session',
            hostId: 'local',
            worktreeId: 'w',
            agent: 'claude',
            sessionKeys: []
          }
        }
      ]
    }
    expect(wantedOfficeGroup(withSession, ids('a', 'far'))).toEqual({
      botIds: ['a'],
      replyMode: { kind: 'mentions' }
    })
  })

  it('keeps a paused bot, and bots sharing a name, by id', () => {
    const tower = office()
    // A paused bot is still listed: it stays a member and its turns fail as unavailable.
    tower.add('paused')
    tower.add('twin-1')
    tower.add('twin-2')
    expect(wantedOfficeGroup(tower.state(), ids('paused', 'twin-1', 'twin-2')).botIds).toEqual([
      'paused',
      'twin-1',
      'twin-2'
    ])
  })

  it('puts back a name an older build gave the Office, in the same one write', () => {
    const tower = office()
    tower.add('a')
    const wanted = wantedOfficeGroup(tower.state(), ids('a'))
    const renamed = { ...applied(null, planOfficeGroup(wanted, null))!, name: 'Office (renamed)' }
    const plan = planOfficeGroup(wanted, renamed)
    expect(plan).toMatchObject({ kind: 'update', name: 'Office', botIds: ['a'] })
    expect(planOfficeGroup(wanted, { ...applied(renamed, plan)!, name: 'Office' })).toEqual({
      kind: 'none'
    })
  })

  it('finds the Office by its flag only, never a group the owner named Office', () => {
    const own = { id: 'mine', name: 'Office', managedBy: undefined }
    expect(findOfficeGroup([own])).toBeNull()
    const managed = { id: 'office', name: 'Office', managedBy: 'office' as const }
    expect(findOfficeGroup([own, managed])).toBe(managed)
  })
})
