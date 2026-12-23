// The Office sync on this computer's runtime, for as long as its tower is open.
import { isBotDeleting } from '../bots/bot-delete'
import { createBotGroup } from '../bots/bot-group-membership'
import { botsThatCouldNotStart } from '../bots/bot-group-start-failures'
import { runtimeBotGroups } from '../bots/bot-group-runtime'
import type { LoftRuntimeService } from '../runtime/loft-runtime'
import { OFFICE_GROUP_NAME } from './office-group-plan'
import { OfficeGroupSync } from './office-group-sync'
import type { TowerService } from './tower-service'

/** Runs the Office sync on this runtime for as long as the tower is open; returns what stops it. */
export function startOfficeGroupSync(runtime: LoftRuntimeService, tower: TowerService): () => void {
  const groups = () => runtimeBotGroups(runtime)
  const run = () => void sync.request()
  const sync = new OfficeGroupSync({
    towerState: () => tower.getState(),
    towerFromFallback: () => tower.startedFromFallback(),
    localBotIds: () => {
      // No bots means no members: deleting the last one already emptied every group.
      const bots = runtime.bots.enabled() ? runtime.bots.list() : []
      return bots.length > 0 ? new Set(bots.map((bot) => bot.id)) : null
    },
    deleting: isBotDeleting,
    couldNotStart: botsThatCouldNotStart,
    groups: () => groups().store.list(),
    // Not through the RPC, which refuses the owner's edits of the Office.
    apply: (plan) => {
      const room = groups()
      return plan.kind === 'create'
        ? createBotGroup(
            room,
            { name: OFFICE_GROUP_NAME, botIds: plan.botIds },
            { replyMode: plan.replyMode, managedBy: 'office' }
          ).then(room.named)
        : room.update({
            groupId: plan.groupId,
            revision: plan.revision,
            botIds: plan.botIds,
            replyMode: plan.replyMode,
            name: plan.name
          })
    }
  })
  const stopTower = tower.onChanged(run)
  // A bot made or deleted (or the list read late after start), or a group's roster or existence
  // changed; a change inside one room names that room and is skipped.
  const stopBots = runtime.onClientEvent(
    (event) => {
      if (
        event.type === 'botsChanged' &&
        (!event.kinds ||
          event.kinds.includes('bot') ||
          (event.kinds.includes('groups') && !event.groupIds))
      ) {
        run()
      }
    },
    { consumesTerminalSideEffects: false }
  )
  run()
  return () => {
    sync.dispose()
    stopTower()
    stopBots()
  }
}
