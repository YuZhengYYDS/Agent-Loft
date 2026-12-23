import React, { useMemo } from 'react'
import { Building2 } from 'lucide-react'
import { ContextMenuItem } from '@/components/ui/context-menu'
import { BotGroupRow } from '@/components/bots/BotGroupRow'
import { openPixelOffice } from '@/components/loft/pixel-office-dialog-state'
import { useTranslate } from '@/i18n/use-translate'
import type { Bot } from '../../../../shared/bot-types'
import type { BotGroup } from '../../../../shared/bots/bot-group'
import { orderOfficeMembers } from '../../../../shared/bots/office-group'
import type { FolderWorkspace } from '../../../../shared/folder-workspaces/folder-workspace-types'

function openDefaultPixelOffice(): void {
  openPixelOffice()
}

/**
 * The single managed Office group row, reusing BotGroupRow with commander-first faces,
 * localized "Office" title + people count, and no rename/edit-members/delete menu actions.
 */
export function SidebarOfficeRow({
  group,
  home,
  members,
  commanderBotId,
  peopleCount,
  isActive,
  onOpen,
  onOpenPixelOffice = openDefaultPixelOffice
}: {
  group: BotGroup
  home: FolderWorkspace
  /** The group's member bots; commander is placed first. */
  members: readonly Bot[]
  commanderBotId: string | null
  /** Displayed headcount; defaults to the resolved member count. */
  peopleCount?: number
  isActive: boolean
  onOpen: () => void
  onOpenPixelOffice?: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const orderedMembers = useMemo(
    () => orderOfficeMembers(members, commanderBotId),
    [members, commanderBotId]
  )
  const count = peopleCount ?? orderedMembers.length
  const countLabel = t('office.section.peopleCount', '{{count}} people', {
    count,
    defaultValue_one: '{{count}} person'
  })
  return (
    <div className="px-1" data-office-managed-row="">
      <BotGroupRow
        group={group}
        home={home}
        members={orderedMembers}
        displayName={t('office.section.title', 'Office')}
        nameMark={
          <span
            data-office-people-count=""
            className="shrink-0 text-2xs leading-none text-muted-foreground tabular-nums"
          >
            {countLabel}
          </span>
        }
        allowRename={false}
        isActive={isActive}
        onOpen={onOpen}
        extraMenuItems={
          <ContextMenuItem onSelect={onOpenPixelOffice}>
            <Building2 className="size-3.5" />
            {t('office.section.openPixelOffice', 'Open Pixel Office')}
          </ContextMenuItem>
        }
      />
    </div>
  )
}
