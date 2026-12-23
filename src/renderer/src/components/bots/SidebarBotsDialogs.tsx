import React from 'react'
import type { Bot } from '../../../../shared/bot-types'
import type { BotGroup } from '../../../../shared/bots/bot-group'
import {
  LazyBotGroupMembersDialog,
  LazyImportBotDialog,
  LazyNewBotDialog
} from './lazy-bot-dialogs'

export function SidebarBotsDialogs({
  newBotOpen,
  onNewBotOpenChange,
  importOpen,
  onImportOpenChange,
  editingGroup,
  onCloseEditingGroup,
  windowScoped,
  bots,
  onOpenBot
}: {
  newBotOpen: boolean
  onNewBotOpenChange: (open: boolean) => void
  importOpen: boolean
  onImportOpenChange: (open: boolean) => void
  editingGroup: BotGroup | 'new' | null
  onCloseEditingGroup: () => void
  windowScoped: boolean
  bots: readonly Bot[]
  onOpenBot: () => void
}): React.JSX.Element {
  return (
    <>
      {newBotOpen ? (
        <LazyNewBotDialog
          open={newBotOpen}
          onOpenChange={onNewBotOpenChange}
          onCreated={onOpenBot}
          onImport={() => onImportOpenChange(true)}
        />
      ) : null}
      {importOpen ? (
        <LazyImportBotDialog
          open={importOpen}
          onOpenChange={onImportOpenChange}
          onCreated={onOpenBot}
        />
      ) : null}
      {editingGroup ? (
        <LazyBotGroupMembersDialog
          group={editingGroup === 'new' ? undefined : editingGroup}
          availableBots={windowScoped ? bots : undefined}
          onClose={onCloseEditingGroup}
        />
      ) : null}
    </>
  )
}
