import { useEffect } from 'react'
import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'

const TOAST_ID = 'workspace-folders-move'
const MAX_LISTED = 4

type Notices = Awaited<ReturnType<typeof window.api.app.getWorkspaceMoveNotices>>

function listed(items: Notices['waiting']): string {
  const lines = items.slice(0, MAX_LISTED).map((item) => `${item.path} (${item.reason})`)
  const more = items.length - MAX_LISTED
  return more > 0 ? [...lines, `+${more}`].join('\n') : lines.join('\n')
}

/** Names the workspaces the move to the new folder is still waiting on, or left where they were. */
export function describeWorkspaceMoveNotices(notices: Notices): string | null {
  const parts: string[] = []
  if (notices.waiting.length > 0) {
    parts.push(
      `${translate(
        'workspaceMove.waiting',
        'These workspaces are in use, so they have not moved to ~/agent-loft/workspaces yet. Close what uses them and restart Agent Loft:'
      )}\n${listed(notices.waiting)}`
    )
  }
  if (notices.skipped.length > 0) {
    parts.push(
      `${translate('workspaceMove.skipped', 'These workspaces stay where they are:')}\n${listed(notices.skipped)}`
    )
  }
  return parts.length > 0 ? parts.join('\n\n') : null
}

export function useWorkspaceMoveNotice(persistedUIReady: boolean): void {
  useEffect(() => {
    if (!persistedUIReady) {
      return
    }
    void window.api.app
      .getWorkspaceMoveNotices()
      .then((notices) => {
        const text = describeWorkspaceMoveNotices(notices)
        if (text) {
          toast.info(translate('workspaceMove.title', 'Some workspaces were not moved'), {
            id: TOAST_ID,
            description: text,
            duration: Infinity,
            closeButton: true,
            classNames: { description: 'whitespace-pre-line break-all' }
          })
        }
      })
      .catch(console.error)
  }, [persistedUIReady])
}
