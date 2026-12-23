import type React from 'react'
import { AttachedWorktreeCards } from '@/components/sidebar/AttachedWorktreeCards'
import { useTranslate } from '@/i18n/use-translate'
import type { Bot } from '../../../../shared/bot-types'
import {
  botSidebarWorkerPagingLabel,
  type BotSidebarChatView
} from '../../../../shared/bots/bot-sidebar-tree'
import type { Worktree } from '../../../../shared/worktree/types'
import { BotChatPaging } from './BotChatRowControls'

/** A chat's workers and their "Show more" paging: under its own row, or Home's straight under the bot. */
export function BotChatLines({
  bot,
  view,
  notes,
  lineageChildrenByParentIdentity,
  onStep,
  onOpen
}: {
  bot: Bot
  view: BotSidebarChatView<Worktree>
  notes: ReadonlyMap<string, string>
  lineageChildrenByParentIdentity: ReadonlyMap<string, Worktree[]>
  onStep: (steps: number) => void
  onOpen: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const { lines, paging, steps } = view
  return (
    <>
      <AttachedWorktreeCards
        roots={lines}
        lineageChildrenByParentIdentity={lineageChildrenByParentIdentity}
        compactLine
        lineOwnerHostId={bot.hostId}
        lineNotes={notes}
        onOpen={onOpen}
      />
      <BotChatPaging
        more={
          paging
            ? [
                {
                  label: botSidebarWorkerPagingLabel(t, paging),
                  onClick: () => onStep(steps + 1)
                }
              ]
            : []
        }
        onFewer={steps > 0 ? () => onStep(0) : null}
        className="pr-2 pb-1 pl-1"
      />
    </>
  )
}
