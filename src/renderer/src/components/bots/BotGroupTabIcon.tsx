import React from 'react'
import { Users } from 'lucide-react'
import { useBots } from '@/lib/bot-catalog'
import { useBotGroups } from '@/lib/bot-group-list'
import type { Bot } from '../../../../shared/bot-types'
import { findBotGroupRoom } from '../../../../shared/bots/bot-group'
import { isOfficeManagedGroup } from '../../../../shared/bots/office-group'
import { botGroupTabFaces } from '../../../../shared/bots/bot-group-face-layout'
import { BotGroupFaces } from './BotGroupFaces'

/** A room tab's group members and whether its tab title can be renamed (threads stay editable; main Office room does not). */
export function useBotGroupTabMembers(roomId: string | null): {
  members: readonly Bot[]
  canRename: boolean
  detail: string | undefined
} {
  const groups = useBotGroups(roomId !== null)
  const place = roomId ? findBotGroupRoom(groups, roomId) : undefined
  const group = place?.group
  const bots = useBots(roomId !== null)
  const members = (group?.members ?? []).flatMap(
    (member) => bots.find((bot) => bot.id === member.botId && bot.hostId === group?.hostId) ?? []
  )
  return {
    members,
    canRename: !(place && !place.threadId && isOfficeManagedGroup(place.group)),
    detail: members.length > 0 ? members.map((member) => member.name).join(', ') : undefined
  }
}

/** A group room tab's icon: its first two members' faces. The tab names everyone. */
export function BotGroupTabIcon({ members }: { members: readonly Bot[] }): React.JSX.Element {
  // Until the group and its bots load, the generic group glyph holds the slot.
  if (members.length === 0) {
    return <Users className="size-3" />
  }
  return (
    <BotGroupFaces
      faces={botGroupTabFaces(members, (bot) => bot.id)}
      className={members.length > 1 ? 'h-3 w-5' : 'size-3'}
    />
  )
}
