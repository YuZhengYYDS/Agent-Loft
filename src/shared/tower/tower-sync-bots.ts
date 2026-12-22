import { LOCAL_EXECUTION_HOST_ID } from '../execution-host/execution-host'
import { TOWER_DEFAULT_COMMANDER_NAME, type TowerBotListing } from './tower-state-contract'
import {
  addMember,
  findBot,
  patchMember,
  releaseSeat,
  restoreMember,
  type Draft,
  type Env
} from './tower-draft'

export function normalizeName(name: string): string {
  return name.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
}

export function syncBots(draft: Draft, env: Env, listing: TowerBotListing): void {
  const seen = new Set<string>()
  const bots = [...listing.bots]
    .sort(
      (a, b) => a.createdAt - b.createdAt || (a.botId < b.botId ? -1 : a.botId > b.botId ? 1 : 0)
    )
    .filter((bot) => !seen.has(bot.botId) && !!seen.add(bot.botId))

  // A list that may be missing bots only renames: admitting from it would seat the commander-to-be as a member.
  if (!listing.complete) {
    for (const bot of bots) {
      const member = findBot(draft, listing.hostId, bot.botId)
      if (member && member.lastKnownName !== bot.name) {
        patchMember(draft, member.memberId, { lastKnownName: bot.name })
      }
    }
    return
  }

  // Free the seats of bots that are gone first, so newcomers fill the lowest free seat.
  for (const member of draft.members) {
    if (
      member.presence === 'active' &&
      member.source.kind === 'bot' &&
      member.source.hostId === listing.hostId &&
      !seen.has(member.source.botId)
    ) {
      releaseSeat(draft, member.memberId)
      patchMember(draft, member.memberId, { presence: 'retired' })
    }
  }

  let defaultCommanderBotId: string | null = null
  if (
    listing.hostId === LOCAL_EXECUTION_HOST_ID &&
    !draft.commanderChosenByOwner &&
    draft.commanderMemberId === null
  ) {
    const wanted = normalizeName(TOWER_DEFAULT_COMMANDER_NAME)
    // Counted over the whole local listing, so hiding one of two namesakes never promotes the other.
    const matches = bots.filter((bot) => normalizeName(bot.name) === wanted)
    defaultCommanderBotId = matches.length === 1 ? matches[0].botId : null
    const chosen = defaultCommanderBotId
      ? findBot(draft, listing.hostId, defaultCommanderBotId)
      : null
    if (chosen?.presence === 'removed') {
      defaultCommanderBotId = null
    } else if (chosen) {
      // Promote before admitting newcomers so they can take the seat it leaves.
      draft.commanderMemberId = chosen.memberId
      draft.dirty = true
      if (chosen.seat) {
        releaseSeat(draft, chosen.memberId)
      }
    }
  }

  for (const bot of bots) {
    const asCommander = bot.botId === defaultCommanderBotId
    const member = findBot(draft, listing.hostId, bot.botId)
    if (!member) {
      addMember(
        draft,
        env,
        {
          source: { kind: 'bot', hostId: listing.hostId, botId: bot.botId },
          lastKnownName: bot.name,
          roleOverride: null,
          profile: null
        },
        null,
        asCommander
      )
      continue
    }
    if (member.presence === 'removed') {
      if (member.lastKnownName !== bot.name) {
        patchMember(draft, member.memberId, { lastKnownName: bot.name })
      }
      continue
    }
    if (member.presence === 'retired') {
      restoreMember(draft, member.memberId, bot.name, null)
    } else if (member.lastKnownName !== bot.name) {
      patchMember(draft, member.memberId, { lastKnownName: bot.name })
    }
  }
}
