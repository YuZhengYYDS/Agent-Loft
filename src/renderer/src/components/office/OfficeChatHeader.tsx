import React, { useMemo, useState } from 'react'
import { Building2, MoreHorizontal, Users } from 'lucide-react'
import { createTowerActions } from '@/components/loft/data/tower-actions'
import { getTowerBridge } from '@/components/loft/data/tower-bridge'
import { openPixelOffice } from '@/components/loft/pixel-office-dialog-state'
import { TowerCommanderConfirmDialog } from '@/components/loft/ui/TowerCommanderConfirmDialog'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import type { Bot } from '../../../../shared/bot-types'
import type { BotGroup } from '../../../../shared/bots/bot-group'
import type { OfficeChatMemberEntry } from '../../../../shared/bots/office-roster'
import { createNonSecureContextUuid } from '../../../../shared/identifiers/non-secure-context-uuid'
import { OfficeChatMemberStrip } from './OfficeChatMemberStrip'
import { useOfficeRoster } from './use-office-roster'

const NOOP = (): void => {}
const RETURN_FALSE = (): boolean => false
const RETURN_NULL = (): null => null
const RETURN_UNDEFINED = (): undefined => undefined

function useOfficeChatCommanderAction() {
  return useMemo(
    () =>
      createTowerActions({
        bridge: getTowerBridge,
        openSession: RETURN_FALSE,
        openHome: RETURN_FALSE,
        botName: RETURN_NULL,
        sessionCandidate: RETURN_NULL,
        sessionPlaces: RETURN_UNDEFINED,
        newId: createNonSecureContextUuid,
        retry: NOOP
      }),
    []
  )
}

/**
 * Office chat header rendered only for the Pixel Office managed group (`managedBy === 'office'`).
 * Shows localized title + people count, Open Pixel Office button, locked group menu, commander-first
 * member strip with per-face Set as commander confirm, not-in-chat popover, and read-only reply line.
 */
export function OfficeChatHeader({
  group,
  bots
}: {
  group: BotGroup
  bots: readonly Bot[]
}): React.JSX.Element {
  const t = useTranslate()
  const towerActions = useOfficeChatCommanderAction()
  const [pendingCommander, setPendingCommander] = useState<OfficeChatMemberEntry | null>(null)

  const { roster } = useOfficeRoster(group, bots)
  const isEmpty = roster.peopleCount === 0
  const commanderEntry = roster.inChat[0]?.isCommander ? roster.inChat[0] : null
  const title = t('office.section.title', 'Office')
  const countLabel = t('office.section.peopleCount', '{{count}} people', {
    count: roster.peopleCount,
    defaultValue_one: '{{count}} person'
  })
  const lockReason = t(
    'office.chat.managedLockReason',
    'The Office follows the pixel office. Add or remove people and set the commander there.'
  )
  const replyLine = commanderEntry
    ? t('office.chat.repliesCommander', 'Replies: Commander ({{name}}), set in the pixel office', {
        name: commanderEntry.bot.name
      })
    : t('office.chat.repliesNoCommander', 'No commander: address someone with @')

  return (
    <header
      data-office-chat-header=""
      className="@container shrink-0 border-b border-border bg-chat-pane px-4 py-2.5"
    >
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
        <div className="flex min-w-0 items-center gap-2">
          <h2
            data-office-chat-title=""
            className="truncate text-sm font-semibold leading-5 text-chat-foreground"
          >
            {title}
          </h2>
          {isEmpty ? null : (
            <span
              data-office-chat-people-count=""
              className="shrink-0 text-xs text-chat-foreground-faint tabular-nums"
            >
              · {countLabel}
            </span>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="xs"
            data-office-open-pixel-office=""
            onClick={() => openPixelOffice()}
          >
            <Building2 className="size-3.5" />
            <span>{t('office.section.openPixelOffice', 'Open Pixel Office')}</span>
          </Button>
          <DropdownMenu>
            <Tooltip>
              <TooltipTrigger asChild>
                <DropdownMenuTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost-muted"
                    size="icon-xs"
                    data-office-chat-more=""
                    aria-label={t('bots.panel.more', 'More')}
                  >
                    <MoreHorizontal className="size-3.5" />
                  </Button>
                </DropdownMenuTrigger>
              </TooltipTrigger>
              <TooltipContent side="bottom" sideOffset={4}>
                {t('bots.panel.more', 'More')}
              </TooltipContent>
            </Tooltip>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuItem onSelect={() => openPixelOffice()}>
                <Building2 className="size-3.5" />
                <span>{t('office.section.openPixelOffice', 'Open Pixel Office')}</span>
              </DropdownMenuItem>
              <Tooltip>
                <TooltipTrigger asChild>
                  <span className="block">
                    <DropdownMenuItem
                      disabled
                      data-office-manage-members-disabled=""
                      onSelect={(event) => event.preventDefault()}
                    >
                      <Users className="size-3.5" />
                      <span>{t('bots.groups.manageMembersMenu', 'Manage members…')}</span>
                    </DropdownMenuItem>
                  </span>
                </TooltipTrigger>
                <TooltipContent side="left" sideOffset={6} className="max-w-64">
                  {lockReason}
                </TooltipContent>
              </Tooltip>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {isEmpty ? (
        <button
          type="button"
          data-office-chat-empty-hint=""
          onClick={() => openPixelOffice()}
          className="mt-1.5 inline-flex cursor-pointer items-center gap-1.5 text-left text-xs leading-4 text-chat-foreground-faint transition-colors hover:text-chat-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Building2 aria-hidden="true" className="size-3.5 shrink-0" />
          <span>{t('office.section.emptyHint', 'Add people in the Pixel Office')}</span>
        </button>
      ) : (
        <>
          <OfficeChatMemberStrip
            inChat={roster.inChat}
            notInChat={roster.notInChat}
            onRequestSetCommander={setPendingCommander}
          />

          <p
            data-office-reply-line=""
            className="mt-1.5 min-h-8 text-xs leading-4 text-chat-foreground-faint break-words @[26rem]:min-h-4"
          >
            {replyLine}
          </p>
        </>
      )}

      {pendingCommander?.towerMemberId ? (
        <TowerCommanderConfirmDialog
          key={pendingCommander.towerMemberId}
          open
          memberId={pendingCommander.towerMemberId}
          memberName={pendingCommander.bot.name}
          isCommander={false}
          setCommander={towerActions.setCommander}
          onClose={() => setPendingCommander(null)}
        />
      ) : null}
    </header>
  )
}
