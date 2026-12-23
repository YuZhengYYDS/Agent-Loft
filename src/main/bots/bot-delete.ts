import { notifyLocalBotOwnershipGone } from '../persistence/window-ownership-item-gone'
import type { BotDeleteParams } from '../../shared/rpc-contract/bots-params'
import type { BotControllerDependencies } from './bot-controller'
import {
  findBotDeleteWorkspace,
  persistBotStore,
  requireBotStore,
  requireStoredBot
} from './bot-controller-store'
import { assertBotOwnsHome, botHomeFolder } from './bot-home'

const deleting = new Set<string>()

/** Between leaving its groups and its record going: still listed, but no group sync may add it back. */
export function isBotDeleting(botId: string): boolean {
  return deleting.has(botId)
}

/** Deletes a bot; run inside the controller's queue. */
export async function deleteStoredBot(
  deps: BotControllerDependencies,
  { botId, deleteFolder }: BotDeleteParams,
  includePending: boolean
): Promise<{ deleted: boolean }> {
  const store = requireBotStore(deps.getStore())
  const bot = requireStoredBot(store, botId, includePending)
  const folderPath = botHomeFolder(bot, deps.botsRoot())
  if (deleteFolder) {
    await assertBotOwnsHome(deps.filesystem, folderPath, botId)
  }
  // First, so none starts a run in a workspace being torn down; a failure leaves the bot to retry.
  await deps.deleteBotAutomations(botId)
  deleting.add(botId)
  try {
    // Before its workspace goes, so its group turns freeze and a room it anchored moves.
    await deps.leaveBotGroups?.(botId)
    // Missing after a by-hand removal or an earlier failed delete; either way, go on.
    const workspace = findBotDeleteWorkspace(store, bot, folderPath, includePending)
    if (workspace) {
      // Stops the workspace's processes, which could otherwise hold the folder open.
      await deps.deleteFolderWorkspace(workspace.id)
    }
    if (deleteFolder) {
      // Before the record goes, so a failed removal can be retried.
      await deps.filesystem.removeTree(folderPath)
    }
    store.removeBot(bot)
    await persistBotStore(store)
  } finally {
    // A failed delete keeps the bot, so a later sync may put it back where it was.
    deleting.delete(botId)
  }
  notifyLocalBotOwnershipGone(bot.folderWorkspaceId)
  await deps.forgetBot?.(bot.id)
  deps.notifyBotsWritten(true)
  return { deleted: true }
}
