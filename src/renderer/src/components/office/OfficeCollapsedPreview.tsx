import React, { useMemo } from 'react'
import { BotAvatar, BotAvatarTile } from '@/components/bots/BotAvatar'
import type { Bot } from '../../../../shared/bot-types'
import { orderOfficeMembers } from '../../../../shared/bots/office-group'

const MAX_FACES_WITHOUT_OVERFLOW = 4
const MAX_FACES_WITH_OVERFLOW = 3

/**
 * Folded Office section face preview: mirrors Bots' circular 20px face strip while keeping
 * the commander first and fitting cleanly at the 220px minimum sidebar width.
 */
export function OfficeCollapsedPreview({
  members,
  commanderBotId,
  unread = false
}: {
  members: readonly Bot[]
  commanderBotId: string | null
  unread?: boolean
}): React.JSX.Element | null {
  const ordered = useMemo(
    () => orderOfficeMembers(members, commanderBotId),
    [members, commanderBotId]
  )
  if (ordered.length === 0) {
    return null
  }
  const hasOverflow = ordered.length > MAX_FACES_WITHOUT_OVERFLOW
  const visible = hasOverflow ? ordered.slice(0, MAX_FACES_WITH_OVERFLOW) : ordered
  const overflowCount = ordered.length - visible.length
  return (
    <span
      data-office-collapsed-preview=""
      className="pointer-events-none isolate flex min-w-0 flex-1 items-center justify-end gap-1 pr-1 pl-0.5"
    >
      <span className="flex shrink-0 items-center gap-1">
        {visible.map((bot) => (
          <span
            key={bot.id}
            data-office-collapsed-face={bot.id}
            className="inline-flex size-5 shrink-0 rounded-full ring-2 ring-sidebar"
          >
            <BotAvatar bot={bot} className="size-5 rounded-full text-2xs" />
          </span>
        ))}
        {overflowCount > 0 ? (
          <span
            data-office-collapsed-overflow=""
            className="inline-flex size-5 shrink-0 rounded-full ring-2 ring-sidebar"
          >
            <BotAvatarTile
              src={null}
              fallback={`+${overflowCount}`}
              className="size-5 rounded-full text-3xs font-medium text-muted-foreground"
            />
          </span>
        ) : null}
      </span>
      {unread ? (
        <span
          aria-hidden="true"
          data-office-collapsed-unread=""
          className="size-1.5 shrink-0 rounded-full bg-sidebar-foreground"
        />
      ) : null}
    </span>
  )
}
