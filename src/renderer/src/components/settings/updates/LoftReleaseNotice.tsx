import { X } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import { useAppStore } from '@/store/index'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { isPairedWebClientWindow } from '@/app-shell/chrome/desktop-window-chrome'

export function LoftReleaseNotice({ sidebar = false }: { sidebar?: boolean }) {
  const t = useTranslate()
  const tag = useAppStoreKey('updateStatus', (s) => (s.state === 'idle' ? s.loftTag : undefined))
  const dismissed = useAppStoreKey('dismissedUpdateVersion')
  if (!tag || isPairedWebClientWindow() || (sidebar && dismissed === tag)) {
    return null
  }
  return (
    <div
      className="mx-2 mb-1 flex min-w-0 items-center gap-1 rounded-lg bg-accent p-2 text-xs"
      role="status"
    >
      <button
        type="button"
        data-loft-release={tag}
        className="min-w-0 flex-1 cursor-pointer text-left wrap-anywhere hover:underline focus-visible:ring-2"
      >
        {t('loftRelease.notice', 'New version {{version}} available. Download on GitHub', {
          version: tag
        })}
      </button>
      {sidebar && (
        <button
          type="button"
          className="shrink-0 cursor-pointer rounded p-1 hover:bg-background focus-visible:ring-2"
          aria-label={t('loftRelease.dismiss', 'Dismiss this version')}
          onClick={() => useAppStore.getState().dismissUpdate(tag)}
        >
          <X className="size-4" />
        </button>
      )}
    </div>
  )
}
