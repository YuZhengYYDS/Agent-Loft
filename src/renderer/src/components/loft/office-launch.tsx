import { FolderOpen, FolderPlus, MessageSquarePlus, Plus, Settings2, Terminal } from 'lucide-react'
import { useNewTabAgentMenuRows } from '@/components/agent/launch-menu/use-new-tab-agent-menu-rows'
import { useTabAgentMenuLaunch } from '@/components/agent/launch-menu/use-tab-agent-menu-launch'
import { navigateFromRail, returnToTerminalView } from '@/components/app-rail/app-rail-navigation'
import { useBotForWorkspace, useBotGroupForWorkspace } from '@/components/bots/bot-workspace'
import { useSharedBotOwnerAgents } from '@/components/bots/sharing/use-shared-bot-menu-reads'
import { useBotNewChatLaunch } from '@/components/bots/use-bot-new-chat-launch'
import { requestNativeChatComposerFocus } from '@/components/native-chat/composer/focus/native-chat-composer-focus-intent'
import { focusTerminalTabSurface } from '@/components/terminal-pane/input/focus/focus-terminal-tab-surface'
import { Button } from '@/components/ui/button'
import { useIntlLocale } from '@/i18n/use-translate'
import { getAgentLabel } from '@/lib/agent-catalog/agent-catalog'
import { useAgentDetectionTargetForWorktree } from '@/lib/agent-session/launch/inventory/useAgentDetectionTarget'
import {
  openProjectWindowCreateComposer,
  openWorkspaceWindowCreateComposer
} from '@/lib/workspace/creation/project-window-create-target'
import { resolveWorktreeDisplayName } from '@/lib/workspace/display/worktree-default-display-name'
import { isWorkspaceSelected } from '@/lib/workspace/ownership/active-workspace-host'
import { isMainWindow } from '@/lib/workspace/ownership/window-ownership-client'
import {
  sharedBotHostOf,
  useSharedBotHosts
} from '@/runtime/hosts/shared-bot-hosts/shared-bot-host-catalog'
import { appStoreActions } from '@/store/actions'
import { useAppStore } from '@/store/index'
import { useAppStoreEntry, useAppStoreKey } from '@/store/use-app-store-keys'
import { useActiveWorktree } from '@/store/workspaces/selection/use-selected-worktree'
import { agentMenuRowSupportsChat } from '../../../../shared/agent-launch/picker/agent-launch-picker-rows'
import type { Bot } from '../../../../shared/bot-types'
import { botHomeOffers } from '../../../../shared/bots/bot-agent-choices'

type OfficeLaunchProps = {
  agent: 'codex' | 'agy' | 'claude'
  onLeave: () => void
}

function newWorkspace(): void {
  if (openProjectWindowCreateComposer('unknown') || openWorkspaceWindowCreateComposer('unknown')) {
    return
  }
  appStoreActions.openModal('new-workspace-composer', { telemetrySource: 'unknown' })
}

function AgentSettings({ onLeave }: Pick<OfficeLaunchProps, 'onLeave'>): React.JSX.Element {
  const zh = useIntlLocale().startsWith('zh')
  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      onClick={() => {
        onLeave()
        appStoreActions.openSettingsTarget({ pane: 'agents', repoId: null })
        appStoreActions.openSettingsPage()
      }}
    >
      <Settings2 />
      {zh ? 'Agent 设置' : 'Agent settings'}
    </Button>
  )
}

type LaunchTarget = {
  worktreeId: string
  id: 'antigravity' | 'codex' | 'claude'
  open: (start: () => boolean) => void
}

// Keep a bot's chat on its owning host, even when viewing a teammate's workspace.
function BotChatLaunch({ bot, worktreeId, id, open }: LaunchTarget & { bot: Bot }) {
  const zh = useIntlLocale().startsWith('zh')
  useSharedBotHosts()
  const shared = sharedBotHostOf(bot.hostId) !== null
  const ownerAgents = useSharedBotOwnerAgents(bot, shared, true)
  const target = useAgentDetectionTargetForWorktree(worktreeId)
  const menu = useNewTabAgentMenuRows(worktreeId, !shared, target)
  const { startSideChat } = useBotNewChatLaunch(bot, worktreeId)
  const offers = botHomeOffers(bot, menu, shared ? { ownerAgents } : null)
  const choice = offers.searchAgents.find((item) => item.agent === id && !item.unavailable)
  if (!shared && menu.state === 'loading') {
    return <span role="status">{zh ? '正在检测可用会话…' : 'Checking availability…'}</span>
  }
  if (!choice) {
    return (
      <span>
        {zh
          ? `当前 Bot 未提供 ${getAgentLabel(id)} 对话`
          : `${getAgentLabel(id)} chat unavailable for this bot`}
      </span>
    )
  }
  return (
    <Button
      type="button"
      size="sm"
      onClick={() =>
        open(() => {
          startSideChat(choice.agent)
          return true
        })
      }
    >
      <MessageSquarePlus />
      {zh ? '新对话' : 'Chat'} · {getAgentLabel(id)}
    </Button>
  )
}

function WorkspaceLaunch({
  worktreeId,
  id,
  open,
  onLeave
}: LaunchTarget & Pick<OfficeLaunchProps, 'onLeave'>) {
  const zh = useIntlLocale().startsWith('zh')
  const target = useAgentDetectionTargetForWorktree(worktreeId)
  const menu = useNewTabAgentMenuRows(worktreeId, true, target)
  const activeGroup = useAppStoreEntry('activeGroupIdByWorktree', worktreeId)
  const groups = useAppStoreEntry('groupsByWorktree', worktreeId)
  const launch = useTabAgentMenuLaunch({
    worktreeId,
    groupId: activeGroup ?? groups?.[0]?.id ?? '',
    onFocusChat: requestNativeChatComposerFocus,
    onFocusTerminal: focusTerminalTabSurface
  })
  const label = getAgentLabel(id)
  if (!target || menu.state === 'loading') {
    return <span role="status">{zh ? `正在检测 ${label}…` : `Checking ${label}…`}</span>
  }

  const rows = menu.rows.filter((row) => row.agent === id)
  const chat = rows.find(agentMenuRowSupportsChat)
  const terminal = menu.detection.detectedIds?.includes(id) && rows.length > 0
  if (!chat && !terminal) {
    return (
      <>
        <span>
          {menu.detection.hostUnavailableReason ??
            (zh ? `当前工作区无法启动 ${label}` : `${label} unavailable in this workspace`)}
        </span>
        <AgentSettings onLeave={onLeave} />
      </>
    )
  }

  const start = (kind: 'chat' | 'cli'): void => {
    // No prompt draft is sent here, so the launch reports acceptance synchronously.
    open(() => launch({ kind, agent: id, executionHostId: rows[0]?.executionHostId }) === true)
  }
  return (
    <>
      {chat && (
        <Button type="button" size="sm" onClick={() => start('chat')}>
          <MessageSquarePlus />
          {chat.kind === 'chat' && chat.setup
            ? zh
              ? '设置'
              : 'Set up'
            : zh
              ? '新对话'
              : 'Chat'} ·{' '}
          {label}
        </Button>
      )}
      {terminal && (
        <Button
          type="button"
          size="sm"
          variant={chat ? 'outline' : 'default'}
          disabled={menu.terminalPending}
          onClick={() => start('cli')}
        >
          <Terminal />
          {menu.terminalPending ? (zh ? '连接中…' : 'Connecting…') : zh ? '终端' : 'Terminal'}
          {!chat && ` · ${label}`}
        </Button>
      )}
    </>
  )
}

export function OfficeLaunch({ agent, onLeave }: OfficeLaunchProps): React.JSX.Element {
  const zh = useIntlLocale().startsWith('zh')
  const id = agent === 'agy' ? 'antigravity' : agent
  const worktreeId = useAppStoreKey('activeWorktreeId')
  const executionHostId = useAppStoreKey('activeWorkspaceExecutionHostId')
  const workspace = useActiveWorktree()
  const bot = useBotForWorkspace(worktreeId, executionHostId ?? undefined)
  const group = useBotGroupForWorkspace(worktreeId)

  if (!worktreeId) {
    return (
      <div className="flex flex-wrap gap-2">
        {isMainWindow() && (
          <Button
            type="button"
            size="sm"
            onClick={() => {
              onLeave()
              appStoreActions.openModal('add-repo')
            }}
          >
            <FolderPlus />
            {zh ? '添加项目' : 'Add project'}
          </Button>
        )}
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => {
            onLeave()
            newWorkspace()
          }}
        >
          <Plus />
          {zh ? '新建工作区' : 'New workspace'}
        </Button>
      </div>
    )
  }

  const open = (start: () => boolean): void => {
    navigateFromRail(() => {
      if (!isWorkspaceSelected(useAppStore.getState(), { worktreeId, executionHostId })) {
        return
      }
      if (start()) {
        returnToTerminalView(useAppStore)
        onLeave()
      }
    })
  }

  return (
    <div className="flex min-w-0 flex-col gap-2 text-xs text-muted-foreground">
      <div className="flex min-w-0 items-center gap-1.5">
        <FolderOpen className="size-3.5 shrink-0" />
        <span className="truncate">
          {zh ? '当前工作区' : 'Workspace'} ·{' '}
          {bot?.name ||
            group?.name ||
            (workspace && resolveWorktreeDisplayName(workspace)) ||
            (zh ? '同步中…' : 'Syncing…')}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {group ? (
          <Button type="button" size="sm" onClick={() => open(() => true)}>
            {zh ? '打开群组工作区' : 'Open group workspace'}
          </Button>
        ) : bot ? (
          <BotChatLaunch bot={bot} worktreeId={worktreeId} id={id} open={open} />
        ) : workspace ? (
          <WorkspaceLaunch worktreeId={worktreeId} id={id} open={open} onLeave={onLeave} />
        ) : null}
      </div>
    </div>
  )
}
