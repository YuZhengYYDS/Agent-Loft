import { Button } from '../../ui/button'
import { LoftReleaseNotice } from './LoftReleaseNotice'
import type React from 'react'
import { useEffect, useState } from 'react'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { SearchableSetting } from '../section-layout/SearchableSetting'
import { SettingsGroup } from '../section-layout/SettingsGroup'
import { useTranslate } from '@/i18n/use-translate'
import { matchesSettingsSearch } from '../search/settings-search'
import { getGeneralUpdatesTitleSearchEntries } from '../general/general-search'
import { getCheckForUpdatesSearchEntry } from './updates-search'

export function GeneralUpdateSettingsSection({
  headerAction
}: { headerAction?: React.ReactNode } = {}): React.JSX.Element {
  const t = useTranslate()
  // Why: searching the card's name (or its old About name) means the whole card, not rows that also match.
  const searchQuery = useAppStoreKey('settingsSearchQuery')
  const showAllRows = matchesSettingsSearch(searchQuery, getGeneralUpdatesTitleSearchEntries())
  const [appVersion, setAppVersion] = useState<string | null>(null)
  useEffect(() => {
    let cancelled = false
    void window.api.updater.getVersion().then((version) => {
      if (!cancelled) {
        setAppVersion(version)
      }
    })
    return () => {
      cancelled = true
    }
  }, [])

  return (
    <SettingsGroup
      key="updates"
      title={t('settings.general.about.title', 'Agent Loft Updates')}
      action={
        // The header sits 4px in; this lines a ghost action's text up with the rows' 20px right edge.
        headerAction ? <div className="pe-2">{headerAction}</div> : undefined
      }
    >
      <SearchableSetting
        title={t(
          'auto.components.settings.GeneralUpdateSettingsSection.6d27bd46e3',
          'Check for updates'
        )}
        description={t(
          'loftRelease.hint',
          'Check GitHub for releases, including prereleases. Downloads and installation are manual.'
        )}
        keywords={getCheckForUpdatesSearchEntry().keywords}
        forceVisible={showAllRows}
      >
        <div className="flex flex-wrap items-center gap-2">
          {appVersion && <span className="text-xs text-muted-foreground">v{appVersion}</span>}
          <Button
            variant="outline"
            size="sm"
            onClick={() => void window.api.updater.check().catch(() => {})}
          >
            {t('settings.about.action.checkForUpdates', 'Check for updates')}
          </Button>
        </div>
      </SearchableSetting>
      <LoftReleaseNotice />
    </SettingsGroup>
  )
}
