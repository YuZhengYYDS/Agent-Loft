import React, { useState } from 'react'
import { callBotRpc } from '@/lib/bot-hosts'
import { Trash2, Users } from 'lucide-react'
import { toast } from 'sonner'
import { ContextMenuItem, ContextMenuSeparator } from '@/components/ui/context-menu'
import { createAgentStatusEpochSelector } from '@/lib/agent-status/evidence/agent-status-epoch-selector'
import { useNow } from '@/lib/window-activity/use-now'
import { useAppStore } from '@/store'
import type { AppState } from '@/store/types'
import { useIntlLocale, useTranslate } from '@/i18n/use-translate'
import { openBotGroup } from '@/lib/bot-group-catalog'
import { botGroupDisplayName } from '@/lib/bot-group-room-label'
import type { Bot } from '../../../../shared/bot-types'
import type { BotGroup } from '../../../../shared/bots/bot-group'
import type { FolderWorkspace } from '../../../../shared/folder-workspaces/folder-workspace-types'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../shared/execution-host/execution-host'
import { folderWorkspaceKey } from '../../../../shared/workspace/identity/workspace-scope'
import { BotAvatar } from './BotAvatar'
import { botRowLineAge, BotHoverLatestLine, BotRowLineView } from './BotRowActivityLine'
import type { BotRowLine } from './bot-row-activity-line'
import { botGroupStatus } from '../../../../shared/bots/bot-group-status'
import { botGroupRowLine } from '../../../../shared/bots/bot-sidebar-entries'
import { BotSidebarRow, type BotSidebarRowSelection } from './BotSidebarRow'
import { BotRowWindowMenuItems } from './BotRowContextMenu'
import { botErrorMessage, botErrorText } from './bot-presentation'
import { botGroupFaces } from '../../../../shared/bots/bot-group-face-layout'
import { BotGroupFaces } from './BotGroupFaces'
import { WindowMarkerBadge } from '@/components/window-ownership/WindowMarkerBadge'
import { focusWindowByKey } from '@/lib/workspace/ownership/window-ownership-client'
import {
  getSidebarWorkspaceMarkerWindowKey,
  useWindowOwnershipIndex
} from '@/lib/workspace/ownership/window-ownership-index'

const createBotGroupStatusSelector = () =>
  createAgentStatusEpochSelector((state: AppState, group: Pick<BotGroup, 'members' | 'threads'>) =>
    botGroupStatus(group, state.agentStatusByPaneKey, Date.now())
  )

/** A group in the Bots or Office section: its members' faces, then the room's newest post. */
export function BotGroupRow({
  group,
  home,
  members,
  isActive,
  onOpen,
  onManageMembers,
  onDelete,
  displayName,
  nameMark = null,
  allowRename = true,
  extraMenuItems = null,
  dragHandle = false,
  beginRename = false,
  onBeginRenameConsumed,
  selection
}: {
  group: BotGroup
  home: FolderWorkspace
  /** Its members' bots, as loaded. */
  members: readonly Bot[]
  isActive: boolean
  onOpen: () => void
  onManageMembers?: () => void
  onDelete?: () => void
  /** Localized or overridden row title; defaults to `group.name`. */
  displayName?: string
  /** Optional mark right after the title, such as the Office people count. */
  nameMark?: React.ReactNode
  /** Managed groups (for example Office) disable renaming from the sidebar. */
  allowRename?: boolean
  /** Optional additional context menu items rendered alongside standard group actions. */
  extraMenuItems?: React.ReactNode
  dragHandle?: boolean
  beginRename?: boolean
  onBeginRenameConsumed?: () => void
  selection?: BotSidebarRowSelection
}): React.JSX.Element {
  const intlLocale = useIntlLocale()
  const t = useTranslate()
  const title = displayName ?? botGroupDisplayName(group, t)
  const workspaceId = folderWorkspaceKey(home.id)
  const ownershipIndex = useWindowOwnershipIndex()
  const windowMarkerKey = getSidebarWorkspaceMarkerWindowKey(
    workspaceId,
    group.hostId,
    ownershipIndex
  )
  const now = useNow(60_000)
  // Recompute only when agentStatusEpoch or group changes (turn/state updates and freshness ticks).
  const [selectGroupStatus] = useState(createBotGroupStatusSelector)
  const status = useAppStore((state) => selectGroupStatus(state, group))
  const line: BotRowLine = {
    kind: 'activity',
    place: null,
    ...botGroupRowLine(group, members, t('bots.groups.you', 'You'))
  }
  return (
    <BotSidebarRow
      avatar={
        <BotGroupFaces
          faces={botGroupFaces(members, (bot) => bot.id)}
          className="size-8"
          slot={32}
        />
      }
      name={title}
      nameMark={nameMark}
      windowBadge={
        windowMarkerKey ? <WindowMarkerBadge windowKey={windowMarkerKey} variant="icon" /> : null
      }
      windowMarkerKey={windowMarkerKey}
      workspaceId={workspaceId}
      hostId={LOCAL_EXECUTION_HOST_ID}
      status={status}
      isUnread={home.isUnread}
      isActive={isActive && !windowMarkerKey}
      dragHandle={dragHandle}
      beginRename={allowRename && beginRename}
      onBeginRenameConsumed={onBeginRenameConsumed}
      onOpen={() => {
        if (windowMarkerKey) {
          void focusWindowByKey(windowMarkerKey).catch(() => {})
          return
        }
        void openBotGroup(group)
          .then(onOpen)
          .catch((error: unknown) => toast.error(botErrorText(error)))
      }}
      onRename={
        allowRename
          ? async (name) => {
              try {
                await callBotRpc(group, 'bots.groups.update', {
                  groupId: group.id,
                  revision: group.revision,
                  name
                })
              } catch (error) {
                throw new Error(botErrorMessage(error))
              }
            }
          : undefined
      }
      age={windowMarkerKey ? null : botRowLineAge(line, now, intlLocale)}
      line={
        windowMarkerKey ? null : <BotRowLineView line={line} unread={home.isUnread} now={now} />
      }
      hoverDetails={() => (
        <BotGroupHoverDetails
          title={title}
          members={members}
          latest={<BotHoverLatestLine line={line} now={now} />}
        />
      )}
      menuHeader={
        windowMarkerKey ? (
          <BotRowWindowMenuItems
            bot={group}
            home={home}
            windowKey={windowMarkerKey}
            offline={false}
            allowPopOut={false}
          />
        ) : null
      }
      menuItems={
        onManageMembers || extraMenuItems ? (
          <>
            {onManageMembers ? (
              <ContextMenuItem onSelect={onManageMembers}>
                <Users className="size-3.5" />
                {t('bots.groups.manageMembersMenu', 'Manage members…')}
              </ContextMenuItem>
            ) : null}
            {extraMenuItems}
          </>
        ) : null
      }
      menuFooter={
        onDelete ? (
          <>
            <ContextMenuSeparator />
            <ContextMenuItem variant="destructive" onSelect={onDelete}>
              <Trash2 className="size-3.5" />
              {t('bots.groups.deleteGroupMenu', 'Delete group…')}
            </ContextMenuItem>
          </>
        ) : null
      }
      selection={selection}
    />
  )
}

function BotGroupHoverDetails({
  title,
  members,
  latest
}: {
  title: string
  members: readonly Bot[]
  /** The row's second line, whole. */
  latest: React.ReactNode
}): React.JSX.Element {
  return (
    <div className="flex flex-col gap-2">
      <div className="break-words text-[13px] font-semibold leading-snug text-foreground">
        {title}
      </div>
      <div className="flex flex-col gap-1.5">
        {members.map((bot) => (
          <div key={bot.id} className="flex items-center gap-2 text-xs text-foreground">
            <BotAvatar bot={bot} className="size-5 rounded text-2xs" />
            <span className="min-w-0 truncate">{bot.name}</span>
          </div>
        ))}
      </div>
      {latest}
    </div>
  )
}
