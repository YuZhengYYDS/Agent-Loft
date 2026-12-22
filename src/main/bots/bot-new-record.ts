// A new bot's record before its home exists: its id, defaults, and what an import made it from.
import { randomUUID } from 'node:crypto'
import { defaultBotLook, mascotAvatar, type BotLook } from '../../shared/bot-avatar'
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

/** `taken` is the looks of the bots this computer already has: a bot made without a picture avoids them. */
export function newBotRecord(
  input: BotCreateParams,
  now: number,
  taken: readonly BotLook[] = []
): Omit<Bot, 'folder' | 'folderWorkspaceId'> {
  const look = input.avatar === undefined ? defaultBotLook(taken) : null
  const avatarColor = input.avatarColor ?? look?.color
  const avatarOutfit = input.avatarOutfit ?? look?.outfit
  return {
    id: randomUUID(),
    name: input.name,
    hostId: LOCAL_EXECUTION_HOST_ID,
    agent: input.agent ?? 'claude',
    ...(input.launch ? { launch: input.launch } : {}),
    ...(input.permissionMode ? { permissionMode: input.permissionMode } : {}),
    avatar: look ? mascotAvatar(look.mascot) : (input.avatar ?? null),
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
