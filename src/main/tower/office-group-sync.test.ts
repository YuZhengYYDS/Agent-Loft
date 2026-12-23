import { describe, expect, it } from 'vitest'
import { BotFailureError } from '../../shared/bots/bot-failure-copy'
import type { BotGroup } from '../../shared/bots/bot-group'
import { applyTowerIntent, emptyTowerState } from '../../shared/tower/tower-state-reducer'
import type { TowerIntent, TowerState } from '../../shared/tower/tower-state-contract'
import { wantedOfficeGroup } from './office-group-plan'
import { OfficeGroupSync } from './office-group-sync'

/** A tower, a bot list and a group store that checks revisions as `updateBotGroup` does, each write
 *  taking a turn of the event loop so other changes can land in between. */
function world(botIds: string[]) {
  let n = 0
  let tower: TowerState = emptyTowerState()
  const intent = (change: TowerIntent) => {
    tower = applyTowerIntent(tower, change, { now: 1, newId: () => `m${++n}` }).state
  }
  const memberOf = (botId: string) =>
    tower.members.find((m) => m.source.kind === 'bot' && m.source.botId === botId)!.memberId
  for (const botId of botIds) {
    intent({ type: 'add-bot', requestId: `add-${botId}`, hostId: 'local', botId, name: botId })
  }
  const bots = new Set(botIds)
  let groups: BotGroup[] = []
  const writes: string[] = []
  const tick = () => new Promise((resolve) => setTimeout(resolve, 0))
  const sync = new OfficeGroupSync({
    towerState: () => tower,
    localBotIds: () => bots,
    groups: () => groups,
    apply: async (plan) => {
      writes.push(plan.kind)
      await tick()
      const members = plan.botIds.map((botId) => ({ botId, sessionId: `s-${botId}` }))
      if (plan.kind === 'create') {
        groups = [
          ...groups,
          {
            id: 'office',
            name: 'Office',
            hostId: 'local',
            revision: 1,
            folder: 'group-office',
            folderWorkspaceId: 'w',
            createdAt: 0,
            members,
            replyMode: plan.replyMode,
            managedBy: 'office'
          }
        ]
        return
      }
      const group = groups.find((g) => g.id === plan.groupId)!
      if (group.revision !== plan.revision) {
        throw new BotFailureError('groupChanged')
      }
      groups = groups.map((g) =>
        g === group ? { ...g, revision: g.revision + 1, members, replyMode: plan.replyMode } : g
      )
    }
  })
  /** What `removeBotFromGroups` does when a bot is deleted: it leaves every room. */
  const deleteBot = (botId: string) => {
    bots.delete(botId)
    groups = groups.map((g) => {
      const members = g.members.filter((m) => m.botId !== botId)
      const replyMode =
        g.replyMode.kind === 'bot' && g.replyMode.botId === botId
          ? { kind: 'mentions' as const }
          : g.replyMode
      return { ...g, revision: g.revision + 1, members, replyMode }
    })
  }
  const office = () => {
    const group = groups.find((g) => g.managedBy === 'office')
    return group && { botIds: group.members.map((m) => m.botId), replyMode: group.replyMode }
  }
  return {
    sync,
    writes,
    office,
    deleteBot,
    tick,
    wanted: () => wantedOfficeGroup(tower, bots),
    setCommander: (botId: string) =>
      intent({ type: 'set-commander', requestId: `c-${++n}`, memberId: memberOf(botId) }),
    groups: () => groups
  }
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
