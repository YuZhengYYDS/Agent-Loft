import React from 'react'
import { Building2 } from 'lucide-react'
import { BOT_SIDEBAR_ROW_CLASS_NAME } from '@/components/bots/BotSidebarRow'
import { openPixelOffice } from '@/components/loft/pixel-office-dialog-state'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'

function openDefaultPixelOffice(): void {
  openPixelOffice()
}

/** Shown under the Office section header until a managed Office group exists; opens the Pixel Office. */
export function OfficeEmptyRow({
  onOpenPixelOffice = openDefaultPixelOffice
}: {
  onOpenPixelOffice?: () => void
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <div className="px-1">
      <button
        type="button"
        data-office-empty-row=""
        onClick={onOpenPixelOffice}
        className={cn(
          BOT_SIDEBAR_ROW_CLASS_NAME,
          'worktree-sidebar-card-hover w-full cursor-pointer text-left text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-worktree-sidebar-ring'
        )}
      >
        <span
          aria-hidden="true"
          className="mr-2 flex size-8 shrink-0 items-center justify-center rounded-md bg-muted/60 text-muted-foreground"
        >
          <Building2 className="size-4" />
        </span>
        <span className="min-w-0 flex-1 text-xs leading-snug text-muted-foreground">
          {t('office.section.emptyHint', 'Add people in the Pixel Office')}
        </span>
      </button>
    </div>
  )
}
