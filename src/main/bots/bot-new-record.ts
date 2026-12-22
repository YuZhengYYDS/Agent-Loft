// A new bot's record before its home exists: its id, defaults, and what an import made it from.
import { randomUUID } from 'node:crypto'
import { isBotMascotId, mascotAvatar } from '../../shared/bot-avatar'
import { defaultBotLook, isMascotDrawn, type BotLook } from '../../shared/bots/bot-default-look'
import type { Bot } from '../../shared/bot-types'
import type { BotImportedFrom } from '../../shared/bots/bot-import'
import { LOCAL_EXECUTION_HOST_ID } from '../../shared/execution-host/execution-host'
import type { BotCreateParams } from '../../shared/rpc-contract/bots-params'

/** What a new bot keeps of the import it was made by; the reply itself goes in its home. */
function importedFrom({
  reply,
  ...from
}: NonNullable<BotCreateParams['importFrom']>): BotImportedFrom {
  return { ...from, ...(reply?.trim() ? { reply: true } : {}) }
}

/**
 * `taken` is the looks of the bots this computer already has. A bot made with no `avatar` avoids them,
 * within the color and outfit its creator gave; a suggested mascot is kept while none of them is drawn as it.
 */
export function newBotRecord(
  input: BotCreateParams,
  now: number,
  taken: readonly BotLook[] = []
): Omit<Bot, 'folder' | 'folderWorkspaceId'> {
  const suggested = input.suggestedMascot
  const kept =
    input.avatar === undefined &&
    suggested !== undefined &&
    isBotMascotId(suggested) &&
    !isMascotDrawn(taken, suggested)
      ? mascotAvatar(suggested)
      : undefined
  const look =
    input.avatar === undefined && kept === undefined
      ? defaultBotLook(taken, Math.random, {
          color: input.avatarColor,
          outfit: input.avatarOutfit
        })
      : null
  const avatarColor = input.avatarColor ?? look?.color
  const avatarOutfit = input.avatarOutfit ?? look?.outfit
  return {
    id: randomUUID(),
    name: input.name,
    hostId: LOCAL_EXECUTION_HOST_ID,
    agent: input.agent ?? 'claude',
    ...(input.launch ? { launch: input.launch } : {}),
    ...(input.permissionMode ? { permissionMode: input.permissionMode } : {}),
    avatar: look ? mascotAvatar(look.mascot) : (kept ?? input.avatar ?? null),
    ...(avatarColor ? { avatarColor } : {}),
    ...(avatarOutfit ? { avatarOutfit } : {}),
    ...(input.projectId ? { projectId: input.projectId } : {}),
    paused: false,
    notifications: { needsPermission: true, taskComplete: true, couldNotFinish: true },
    members: [],
    slack: null,
    chatSessionId: null,
    firstRun: true,
    ...(input.importFrom ? { importedFrom: importedFrom(input.importFrom) } : {}),
    linear: null,
    github: null,
    createdAt: now,
    updatedAt: now
  }
}
