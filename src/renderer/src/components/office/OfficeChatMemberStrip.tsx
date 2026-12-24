import React, { useState } from 'react'
import { Building2, Crown, Info, Star } from 'lucide-react'
import { BotAvatar } from '@/components/bots/BotAvatar'
import { openPixelOffice } from '@/components/loft/pixel-office-dialog-state'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import type {
  OfficeChatMemberEntry,
  OfficeNotInChatPerson,
  OfficeNotInChatReason
} from '../../../../shared/bots/office-roster'

/** Visible non-commander faces before collapsing the rest into a `+N` popover button. */
const MAX_VISIBLE_OTHER_FACES = 6
const MAX_VISIBLE_WITHOUT_COMMANDER = 7

function notInChatReasonLabel(reason: OfficeNotInChatReason, t: Translate): string {
  switch (reason) {
    case 'not-a-bot':
      return t('office.chat.reasonNotABot', 'not a Bot')
    case 'remote-host':
      return t('office.chat.reasonRemoteHost', 'on another computer')
    case 'over-limit':
      return t('office.chat.reasonOverLimit', 'over the 32 limit')
    case 'not-synced':
      return t('office.chat.reasonNotSynced', 'not yet in chat')
  }
}

function MemberFaceMenu({
  entry,
  tooltip,
  onRequestSetCommander,
  trigger
}: {
  entry: OfficeChatMemberEntry
  tooltip?: string
  onRequestSetCommander: (entry: OfficeChatMemberEntry) => void
  trigger: React.ReactNode
}): React.JSX.Element {
  const t = useTranslate()
  const canSetCommander = !entry.isCommander && entry.towerMemberId !== null
  return (
    <DropdownMenu>
      {tooltip ? (
        <Tooltip>
          <TooltipTrigger asChild>
            <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
          </TooltipTrigger>
          <TooltipContent side="bottom" sideOffset={4}>
            {tooltip}
          </TooltipContent>
        </Tooltip>
      ) : (
        <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
      )}
      <DropdownMenuContent align="start" className="w-52">
        <DropdownMenuLabel>
          <span className="flex items-center gap-1.5">
            <span className="truncate">{entry.bot.name}</span>
            {entry.isCommander ? (
              <Star aria-hidden="true" className="size-3 shrink-0 fill-current text-chat-warning" />
            ) : null}
          </span>
        </DropdownMenuLabel>
        {!entry.isCommander ? (
          canSetCommander ? (
            <DropdownMenuItem onSelect={() => onRequestSetCommander(entry)}>
              <Crown className="size-3.5" />
              <span>{t('tower.badgeMenu.setCommander', 'Set as commander')}</span>
            </DropdownMenuItem>
          ) : (
            <Tooltip>
              <TooltipTrigger asChild>
                <span className="block">
                  <DropdownMenuItem
                    disabled
                    data-office-set-commander-disabled=""
                    onSelect={(event) => event.preventDefault()}
                  >
                    <Crown className="size-3.5" />
                    <span>{t('tower.badgeMenu.setCommander', 'Set as commander')}</span>
                  </DropdownMenuItem>
                </span>
              </TooltipTrigger>
              <TooltipContent side="right" sideOffset={6} className="max-w-64">
                {t('office.chat.commanderTargetGone', 'That person is no longer in the office.')}
              </TooltipContent>
            </Tooltip>
          )
        ) : null}
        <DropdownMenuItem
          onSelect={() =>
            openPixelOffice(entry.towerMemberId ? { memberId: entry.towerMemberId } : undefined)
          }
        >
          <Building2 className="size-3.5" />
          <span>{t('office.chat.openInPixelOffice', 'Open in Pixel Office')}</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function OverflowMembersPopover({
  entries,
  onRequestSetCommander
}: {
  entries: readonly OfficeChatMemberEntry[]
  onRequestSetCommander: (entry: OfficeChatMemberEntry) => void
}): React.JSX.Element {
  const t = useTranslate()
  const [open, setOpen] = useState(false)
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          data-office-members-overflow=""
          aria-label={t('office.chat.moreMembers', '+{{count}} more members', {
            count: entries.length,
            defaultValue_one: '+{{count}} more member'
          })}
          className="inline-flex h-6 shrink-0 cursor-pointer items-center justify-center rounded-full border border-border bg-muted/60 px-2 text-2xs font-medium text-muted-foreground tabular-nums transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          +{entries.length}
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64" wheelScroll>
        <div className="p-1.5">
          <div className="px-2 py-1 text-2xs font-semibold text-muted-foreground">
            {t('office.chat.moreMembersTitle', 'More in chat ({{count}})', {
              count: entries.length,
              defaultValue_one: 'More in chat ({{count}})'
            })}
          </div>
          <div className="scrollbar-sleek max-h-60 overflow-y-auto">
            {entries.map((entry) => (
              <MemberFaceMenu
                key={entry.bot.id}
                entry={entry}
                onRequestSetCommander={(selected) => {
                  setOpen(false)
                  onRequestSetCommander(selected)
                }}
                trigger={
                  <button
                    type="button"
                    data-office-overflow-member={entry.bot.id}
                    className="flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs text-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <BotAvatar bot={entry.bot} className="size-5 shrink-0 rounded-full text-2xs" />
                    <span className="min-w-0 flex-1 truncate">{entry.bot.name}</span>
                  </button>
                }
              />
            ))}
          </div>
        </div>
      </PopoverContent>
    </Popover>
  )
}

function NotInChatPopover({
  people
}: {
  people: readonly OfficeNotInChatPerson[]
}): React.JSX.Element {
  const t = useTranslate()
  const chipLabel = t('office.chat.notInChatChip', '{{count}} not in chat', {
    count: people.length,
    defaultValue_one: '{{count}} not in chat'
  })
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          data-office-not-in-chat-chip=""
          className="inline-flex h-6 shrink-0 cursor-pointer items-center gap-1 rounded-full border border-border bg-muted/50 px-2 text-2xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span className="tabular-nums">{chipLabel}</span>
          <Info aria-hidden="true" className="size-3 shrink-0" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72" wheelScroll>
        <div className="p-2.5">
          <div className="mb-1.5 text-xs font-semibold text-foreground">
            {t('office.chat.notInChatTitle', 'In the Pixel Office, not in this chat')}
          </div>
          <ul
            data-office-not-in-chat-list=""
            className="scrollbar-sleek max-h-60 space-y-1 overflow-y-auto"
          >
            {people.map((person) => (
              <li
                key={person.memberId}
                data-office-not-in-chat-person={person.memberId}
                className="flex items-center justify-between gap-2 rounded-md px-1.5 py-1 text-xs"
              >
                <span className="min-w-0 truncate font-medium text-foreground">{person.name}</span>
                <span className="shrink-0 text-2xs text-muted-foreground">
                  {notInChatReasonLabel(person.reason, t)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </PopoverContent>
    </Popover>
  )
}

/**
 * Commander-first members strip with per-face menus, bounded visible faces + `+N` overflow popover,
 * and the `N not in chat` info popover. Wraps cleanly at narrow widths with zero overflow or overlap.
 */
export function OfficeChatMemberStrip({
  inChat,
  notInChat,
  onRequestSetCommander
}: {
  inChat: readonly OfficeChatMemberEntry[]
  notInChat: readonly OfficeNotInChatPerson[]
  onRequestSetCommander: (entry: OfficeChatMemberEntry) => void
}): React.JSX.Element | null {
  const t = useTranslate()
  if (inChat.length === 0 && notInChat.length === 0) {
    return null
  }
  const commander = inChat[0]?.isCommander ? inChat[0] : null
  const others = commander ? inChat.slice(1) : inChat
  const maxVisibleOthers = commander ? MAX_VISIBLE_OTHER_FACES : MAX_VISIBLE_WITHOUT_COMMANDER
  const visibleOthers = others.slice(0, maxVisibleOthers)
  const overflowOthers = others.slice(maxVisibleOthers)

  return (
    <div
      data-office-members-strip=""
      className="mt-2 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1.5"
    >
      {commander ? (
        <MemberFaceMenu
          entry={commander}
          onRequestSetCommander={onRequestSetCommander}
          trigger={
            <button
              type="button"
              data-office-member-face={commander.bot.id}
              data-office-commander="true"
              aria-label={t('office.chat.commanderFaceAria', '{{name}}, commander', {
                name: commander.bot.name
              })}
              className="inline-flex h-7 max-w-44 min-w-0 shrink cursor-pointer items-center gap-1.5 rounded-full border border-border bg-secondary/60 pr-2.5 pl-1 text-xs font-medium text-chat-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <BotAvatar bot={commander.bot} className="size-5 shrink-0 rounded-full text-2xs" />
              <Star
                aria-hidden="true"
                data-office-commander-mark=""
                className="size-3 shrink-0 fill-current text-chat-warning"
              />
              <span className="min-w-0 truncate">{commander.bot.name}</span>
            </button>
          }
        />
      ) : null}

      {commander && visibleOthers.length > 0 ? (
        <span aria-hidden="true" className="h-4 w-px shrink-0 bg-border" />
      ) : null}

      {visibleOthers.length > 0 ? (
        <div className="flex min-w-0 flex-wrap items-center gap-1">
          {visibleOthers.map((entry) => (
            <MemberFaceMenu
              key={entry.bot.id}
              entry={entry}
              tooltip={entry.bot.name}
              onRequestSetCommander={onRequestSetCommander}
              trigger={
                <button
                  type="button"
                  data-office-member-face={entry.bot.id}
                  aria-label={entry.bot.name}
                  className="inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-full ring-1 ring-border transition-colors hover:ring-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <BotAvatar bot={entry.bot} className="size-6 rounded-full text-2xs" />
                </button>
              }
            />
          ))}
          {overflowOthers.length > 0 ? (
            <OverflowMembersPopover
              entries={overflowOthers}
              onRequestSetCommander={onRequestSetCommander}
            />
          ) : null}
        </div>
      ) : null}

      {notInChat.length > 0 ? <NotInChatPopover people={notInChat} /> : null}
    </div>
  )
}
