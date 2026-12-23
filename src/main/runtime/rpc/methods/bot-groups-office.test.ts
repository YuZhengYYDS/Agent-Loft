import { afterEach, describe, expect, it } from 'vitest'
import type { BotGroup } from '../../../../shared/bots/bot-group'
import { BotGroupStore } from '../../../bots/bot-group-store'
import { OrchestrationDb } from '../../orchestration/db/orchestration-db'
import type { RpcContext } from '../core'
import { BOT_GROUP_METHODS } from './bot-groups'

// The Office follows the pixel office alone: its flag survives every write, and the owner's RPC
// cannot change its members or replier, nor delete it, while ordinary groups stay editable.

const databases: OrchestrationDb[] = []
afterEach(() => {
  for (const database of databases.splice(0)) {
    database.close()
  }
})

const BOTS = [
  { id: 'fable', hostId: 'local', name: 'Fable 5.2', agent: 'claude', paused: false },
  { id: 'sage', hostId: 'local', name: 'Sage', agent: 'claude', paused: false }
]

function group(id: string, name: string, managed: boolean): BotGroup {
  return {
    id,
    name,
    hostId: 'local',
    revision: 1,
    folder: `group-${id}`,
    folderWorkspaceId: `home-${id}`,
    createdAt: 1,
    members: BOTS.map((bot) => ({ botId: bot.id, sessionId: `bot-group-member-${id}-${bot.id}` })),
    replyMode: { kind: 'bot', botId: 'fable' },
    ...(managed ? { managedBy: 'office' as const } : {})
  }
}

function host() {
  const orchestration = new OrchestrationDb(':memory:')
  databases.push(orchestration)
  const runtime = {
    getOrchestrationDb: () => orchestration,
    bots: { list: () => BOTS, enabled: () => true, assertEnabled: () => undefined },
    notifyBotGroupsChanged: () => undefined
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: these methods read the bots, the group store and the change notice only.
  const context = { caller: { kind: 'desktop' }, runtime } as unknown as RpcContext
  const store = new BotGroupStore(orchestration)
  store.put(group('dev', 'Agent Loft开发', false))
  store.put(group('office', 'Office', true))
  return { orchestration, store, context }
}

/** A method's handler, called with params as a client sends them. */
const method = (name: string) => {
  const found = BOT_GROUP_METHODS.find((entry) => entry.name === name)!
  return {
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the list's union of handlers takes each method's own params; these are valid for the method named.
    handler: found.handler as (params: unknown, context: RpcContext) => Promise<unknown>
  }
}

describe('the Office group record', () => {
  it('keeps its flag through the store, the listing and an older build writing it back', () => {
    const { orchestration, store } = host()
    expect(store.get('office').managedBy).toBe('office')
    expect(store.listing().find((entry) => entry.id === 'office')?.managedBy).toBe('office')
    expect(store.get('dev').managedBy).toBeUndefined()

    // What a build without the field writes back for an edit: its own schema's keys only.
    const { db } = orchestration
    const row = db.prepare('SELECT record FROM bot_groups WHERE id = ?').get('office')!
    const { managedBy: _dropped, ...older } = JSON.parse(String(row.record))
    db.prepare('UPDATE bot_groups SET record = ? WHERE id = ?').run(
      JSON.stringify({ ...older, revision: 2 }),
      'office'
    )
    expect(store.get('office')).toMatchObject({ revision: 2, managedBy: 'office' })
  })

  it("refuses the owner's member, replier and delete edits on the Office only", async () => {
    const { store, context } = host()
    const update = method('bots.groups.update')
    for (const edit of [{ botIds: ['fable'] }, { replyMode: { kind: 'mentions' as const } }]) {
      await expect(
        update.handler({ groupId: 'office', revision: 1, ...edit }, context)
      ).rejects.toMatchObject({ data: { botFailure: { code: 'groupOfficeManaged' } } })
    }
    // Each refusal names what was asked for.
    for (const [edit, code] of [
      [{ name: 'Renamed' }, 'groupOfficeRenamed'],
      [{ remoteBots: [] }, 'groupOfficeRemote'],
      [{ name: 'Renamed', botIds: ['fable'] }, 'groupOfficeManaged']
    ] as const) {
      await expect(
        update.handler({ groupId: 'office', revision: 1, ...edit }, context)
      ).rejects.toMatchObject({ data: { botFailure: { code } } })
    }
    await expect(
      method('bots.groups.delete').handler({ groupId: 'office' }, context)
    ).rejects.toMatchObject({ data: { botFailure: { code: 'groupOfficeKept' } } })
    expect(store.get('office')).toEqual(group('office', 'Office', true))

    // An ordinary group, even one named like a real team's, is edited as before.
    await update.handler({ groupId: 'dev', revision: 1, replyMode: { kind: 'all' } }, context)
    expect(store.get('dev')).toMatchObject({ revision: 2, replyMode: { kind: 'all' } })
  })
})
