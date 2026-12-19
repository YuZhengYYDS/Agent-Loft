import { translate } from '@/i18n/i18n'
import { BOT_DISCORD_OFF } from '../../../../../shared/connector-bot-discord-contract'
import type { Bot } from '../../../../../shared/bot-types'
import { HOW_TO_ASK_ESCAPED } from '../BotHowToAsk'
import { hostSetupErrorMessage } from '../bot-host-copy'

/** What to tell the owner for a Discord error code, the cloud's or the host's; `hostName` names a server. */
export function botDiscordErrorMessage(code: string, hostName: string | null): string {
  const onHost = hostSetupErrorMessage(code, 'Discord', hostName)
  if (onHost) {
    return onHost
  }
  switch (code) {
    case BOT_DISCORD_OFF:
      return translate('bots.discord.errors.off', 'Discord isn’t available yet.')
    case 'discord_not_allowed':
      return translate(
        'bots.discord.errors.notAllowed',
        'Cloud connectors are disabled in local Agent Loft.'
      )
    case 'discord_capacity_reached':
      return translate(
        'bots.discord.errors.capacityReached',
        "Agent Loft can't be added to more Discord servers right now. Try again later."
      )
    case 'not_linked':
      return translate(
        'bots.discord.errors.notLinked',
        'Link your Discord account first, then try again.'
      )
    case 'not_installed':
      return translate(
        'bots.discord.errors.notInstalled',
        'Agent Loft isn’t installed in that Discord server.'
      )
    case 'not_connected':
      return translate(
        'bots.discord.errors.notConnected',
        'That Discord server is already disconnected.'
      )
    case 'not_a_member':
      return translate(
        'bots.discord.errors.notAMember',
        'Your linked Discord account must be a member of that server.'
      )
    case 'expired':
      return translate(
        'bots.discord.errors.replaced',
        'Discord sign-in didn’t finish. A newer sign-in may have replaced it. Start again.'
      )
    case 'wrong_account':
      return translate(
        'bots.discord.errors.wrongAccount',
        'Cloud connectors are disabled in local Agent Loft.'
      )
    case 'rate_limited':
      return translate(
        'bots.discord.errors.rateLimited',
        'Too many tries. Wait a minute, then try again.'
      )
    case 'discord_unavailable':
      return translate('bots.discord.errors.unavailable', 'Discord did not answer. Try again.')
    case 'signed_out':
      return translate('bots.discord.errors.signedOut', 'Cloud connectors are disabled in local Agent Loft.')
    case 'cloud_unreachable':
      return translate(
        'bots.discord.errors.unreachable',
        'Cloud connectors are disabled in local Agent Loft.'
      )
    default:
      return translate('bots.errors.generic', 'Something went wrong. Try again.')
  }
}

/** "How to ask" on Discord; render it with BotHowToAsk. */
export function discordHowToAsk(bot: Pick<Bot, 'folder'>): string {
  return translate(
    'bots.discord.howToAsk',
    'Cloud Discord bot mentions (<code>@bot</code> / <code>@bot {{handle}}</code>) are disabled in local Agent Loft.',
    { handle: bot.folder, ...HOW_TO_ASK_ESCAPED }
  )
}

/** Example named mention for Discord. */
export function discordMention(bot: Pick<Bot, 'folder'>): string {
  return `@bot ${bot.folder}`
}
