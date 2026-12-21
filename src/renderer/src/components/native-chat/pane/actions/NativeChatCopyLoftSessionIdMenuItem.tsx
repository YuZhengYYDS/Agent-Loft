import { Copy } from 'lucide-react'
import { toast } from 'sonner'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'

export type CopyLoftIdMenuItemCopy = {
  label: string
  tooltip: string
  copied: string
  failed: string
}

// Module level: React Compiler can't lower try/catch/finally inside a component.
async function copyLoftId(
  resolveLoftSessionId: () => Promise<string | null>,
  copy: CopyLoftIdMenuItemCopy,
  onSettled: (() => void) | undefined
): Promise<void> {
  try {
    const loftSessionId = await resolveLoftSessionId()
    if (loftSessionId) {
      await window.api.ui.writeClipboardText(loftSessionId)
      toast.success(copy.copied)
    } else {
      toast.error(copy.failed)
    }
  } catch {
    toast.error(copy.failed)
  } finally {
    onSettled?.()
  }
}

/** Copies an Agent Loft id the host resolves at click, `agent_loft_session_id:<id>`; null resolves as a failure. */
export function CopyLoftIdMenuItem({
  resolveLoftSessionId,
  copy,
  onSettled
}: {
  resolveLoftSessionId: () => Promise<string | null>
  copy: CopyLoftIdMenuItemCopy
  onSettled?: () => void
}): React.JSX.Element {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <DropdownMenuItem onSelect={() => void copyLoftId(resolveLoftSessionId, copy, onSettled)}>
          <Copy />
          {copy.label}
        </DropdownMenuItem>
      </TooltipTrigger>
      <TooltipContent side="right" sideOffset={8} className="max-w-[220px]">
        {copy.tooltip}
      </TooltipContent>
    </Tooltip>
  )
}

/** Copies the chat's Agent Loft session ID from the host: `agent_loft_session_id:<root>`, which `/clear` keeps. */
export function NativeChatCopyLoftSessionIdMenuItem({
  resolveLoftSessionId
}: {
  resolveLoftSessionId: () => Promise<string | null>
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <CopyLoftIdMenuItem
      resolveLoftSessionId={resolveLoftSessionId}
      copy={{
        label: t(
          'components.native-chat.contextMenu.copyLoftSessionId',
          'Copy Agent Loft Session ID'
        ),
        tooltip: t(
          'components.native-chat.contextMenu.loftSessionIdTooltip',
          "Agent Loft's ID for this chat, separate from the agent CLI's own session ID. Agents use it to refer to each other through Agent Loft."
        ),
        copied: t(
          'components.native-chat.contextMenu.loftSessionIdCopied',
          'Agent Loft session ID copied'
        ),
        failed: t(
          'components.native-chat.contextMenu.loftSessionIdCopyFailed',
          'Unable to copy Agent Loft session ID'
        )
      }}
    />
  )
}
