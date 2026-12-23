import React, { useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { SidebarSectionHeader } from '@/components/sidebar/SidebarSectionHeader'
import { useRowKeyboardPreview } from '@/components/sidebar/worktree-list/navigation/sidebar-keyboard-cycle-state'
import {
  clearOfficeKeyboardCycleEntries,
  publishOfficeKeyboardCycleEntries
} from '@/components/sidebar/worktree-list/navigation/office-keyboard-cycle-entries'
import type { BotsKeyboardCycleEntry } from '@/components/sidebar/worktree-list/navigation/bots-keyboard-cycle-entries'
import { botSidebarEntryKey } from '@/components/bots/bot-sidebar-entry-keys'
import { botErrorText } from '@/components/bots/bot-presentation'
import { getTowerBridge } from '@/components/loft/data/tower-bridge'
import { useTowerState } from '@/components/loft/data/use-tower-state'
import { useTowerBots } from '@/components/loft/data/use-tower-bot-sync'
import { useTranslate } from '@/i18n/use-translate'
import { useBotHomeWorkspaces, useBots } from '@/lib/bot-catalog'
import { openBotGroup } from '@/lib/bot-group-catalog'
import { useBotGroups } from '@/lib/bot-group-list'
import { cn } from '@/lib/class-names'
import { appStoreActions } from '@/store/actions'
import { selectFrontTab } from '@/store/slices/tabs/active-tab-selection'
import { useAppStoreFields, useAppStoreKey } from '@/store/use-app-store-keys'
import { findBotGroupRoom, type BotGroup } from '../../../../shared/bots/bot-group'
import { findOfficeManagedGroup } from '../../../../shared/bots/office-group'
import { buildOfficeRosterSummary } from '../../../../shared/bots/office-roster'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../shared/execution-host/execution-host'
import { OFFICE_SECTION_GROUP_KEY } from '../../../../shared/sidebar-list/sections/group-keys'
import { composeWorktreeHostIdentity } from '../../../../shared/worktree/host-qualified-identity'
import { folderWorkspaceKey } from '../../../../shared/workspace/identity/workspace-scope'
import { OfficeCollapsedPreview } from './OfficeCollapsedPreview'
import { OfficeEmptyRow } from './OfficeEmptyRow'
import { SidebarOfficeRow } from './SidebarOfficeRow'

const ACTIVE_ROOM_STORE_FIELDS = [
  'activeView',
  'activeWorkspaceKey',
  'activeWorktreeId',
  'activeGroupIdByWorktree',
  'groupsByWorktree',
  'unifiedTabsByWorktree'
] as const

const NO_OFFICE_GROUPS: readonly BotGroup[] = []

/**
 * Top-level Office sidebar section: mounts tower bot sync while the sidebar shows Office,
 * displays the single managed Office group row (or an empty hint opening Pixel Office),
 * and folds to a commander-first face preview header.
 */
export function SidebarOfficeSection({
  onOpenOffice,
  reorderable = false,
  beforeProjects = true
}: {
  onOpenOffice: () => void
  reorderable?: boolean
  /** Places the divider on the edge facing the next section without doubling Bots' seam. */
  beforeProjects?: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const bridge = getTowerBridge()
  const { state: towerState, retries } = useTowerState(bridge)
  // Closes the admission gap: sync-bots runs whenever the sidebar shows Office, not only when PixelOffice opens.
  useTowerBots(bridge, true, { state: towerState, retries })

  const collapsed = useAppStoreKey('collapsedGroups', (s) => s.has(OFFICE_SECTION_GROUP_KEY))
  const bots = useBots()
  const groups = useBotGroups(true)
  const officeGroup = useMemo(() => findOfficeManagedGroup(groups), [groups])
  const officeGroups = useMemo(
    () => (officeGroup ? [officeGroup] : NO_OFFICE_GROUPS),
    [officeGroup]
  )
  const roster = useMemo(
    () => (officeGroup ? buildOfficeRosterSummary(officeGroup, bots, towerState) : null),
    [officeGroup, bots, towerState]
  )
  const commanderBotId = roster?.commanderBotId ?? null
  const orderedMembers = useMemo(() => roster?.inChat.map((entry) => entry.bot) ?? [], [roster])
  const folderWorkspaces = useBotHomeWorkspaces(orderedMembers, officeGroups)
  const officeHome = useMemo(
    () =>
      officeGroup
        ? (folderWorkspaces.find(
            (workspace) =>
              workspace.id === officeGroup.folderWorkspaceId &&
              (workspace.executionHostId ?? LOCAL_EXECUTION_HOST_ID) === officeGroup.hostId
          ) ?? null)
        : null,
    [officeGroup, folderWorkspaces]
  )
  const activeRoomId = useAppStoreFields(ACTIVE_ROOM_STORE_FIELDS, (state) => {
    const tab = selectFrontTab(state)
    return tab?.contentType === 'room' ? tab.entityId : null
  })
  const activeGroupId = activeRoomId ? findBotGroupRoom(officeGroups, activeRoomId)?.group.id : null

  const officeIdentity =
    officeGroup && officeHome
      ? composeWorktreeHostIdentity(officeGroup.hostId, folderWorkspaceKey(officeHome.id))
      : null
  const keyboardPreview = useRowKeyboardPreview(
    officeIdentity
      ? (preview) =>
          composeWorktreeHostIdentity(preview.executionHostId, preview.worktreeId) ===
          officeIdentity
      : null
  )
  const isRowActive =
    officeGroup !== null &&
    officeHome !== null &&
    (keyboardPreview
      ? keyboardPreview.worktreeId === folderWorkspaceKey(officeHome.id) &&
        keyboardPreview.executionHostId === officeGroup.hostId
      : activeGroupId === officeGroup.id)

  const [cycleOwner] = useState(() => Symbol('office-keyboard-cycle'))
  const cycleStateRef = useRef({
    collapsed,
    officeGroup,
    officeHome,
    onOpenOffice
  })
  useEffect(() => {
    cycleStateRef.current = { collapsed, officeGroup, officeHome, onOpenOffice }
  })
  useEffect(() => {
    publishOfficeKeyboardCycleEntries(cycleOwner, (): readonly BotsKeyboardCycleEntry[] => {
      const current = cycleStateRef.current
      if (current.collapsed || !current.officeGroup || !current.officeHome) {
        return []
      }
      const group = current.officeGroup
      const home = current.officeHome
      return [
        {
          entryKey: botSidebarEntryKey(group),
          worktreeId: folderWorkspaceKey(home.id),
          executionHostId: group.hostId,
          open: () => {
            void openBotGroup(group)
              .then(current.onOpenOffice)
              .catch((error: unknown) => toast.error(botErrorText(error)))
            return true
          }
        }
      ]
    })
    return () => clearOfficeKeyboardCycleEntries(cycleOwner)
  }, [cycleOwner])

  const peopleCount = roster?.peopleCount ?? 0

  const collapseLabel = collapsed
    ? t('office.section.expand', 'Expand Office')
    : t('office.section.collapse', 'Collapse Office')
  const foldLabel = officeGroup
    ? t('office.section.summary', '{{action}}, {{count}} people', {
        action: collapseLabel,
        count: peopleCount,
        defaultValue_one: '{{action}}, {{count}} person'
      })
    : collapseLabel

  return (
    <div
      data-sidebar-office-section=""
      className={cn(
        'flex shrink-0 flex-col border-worktree-sidebar-section-divider pb-2',
        beforeProjects ? 'border-b' : 'border-t'
      )}
    >
      <SidebarSectionHeader
        title={t('office.section.title', 'Office')}
        sectionId="office"
        reorderable={reorderable}
        fold={{
          collapsed,
          label: foldLabel,
          tooltip: collapseLabel,
          onToggle: () => appStoreActions.toggleCollapsedGroup(OFFICE_SECTION_GROUP_KEY)
        }}
        summary={
          collapsed && officeGroup ? (
            <OfficeCollapsedPreview
              members={orderedMembers}
              commanderBotId={commanderBotId}
              unread={officeHome?.isUnread === true}
            />
          ) : null
        }
        actions={null}
      />
      {collapsed ? null : officeGroup && officeHome ? (
        <SidebarOfficeRow
          group={officeGroup}
          home={officeHome}
          members={orderedMembers}
          commanderBotId={commanderBotId}
          peopleCount={peopleCount}
          isActive={isRowActive}
          onOpen={onOpenOffice}
        />
      ) : officeGroup ? null : (
        <OfficeEmptyRow />
      )}
    </div>
  )
}
