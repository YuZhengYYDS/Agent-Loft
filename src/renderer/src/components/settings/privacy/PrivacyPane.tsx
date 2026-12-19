import { useEffect, useState } from 'react'
import { ShieldCheck } from 'lucide-react'
import { isWebClientLocation } from '@/app-shell/platform/web-client-location'
import { useMountedRef } from '@/hooks/useMountedRef'
import type { GlobalSettings } from '../../../../../shared/settings/global-settings-types'
import type { TelemetryConsentState } from '../../../../../shared/telemetry/telemetry-consent-types'
import { Label } from '../../ui/label'
import { Switch } from '../../ui/switch'
import {
  PRIVACY_URL,
  getConsentState,
  setOptIn as telemetrySetOptIn
} from '../../../diagnostics/telemetry/telemetry'
import { PrivacyDiagnosticsSection } from './PrivacyDiagnosticsSection'
import { PRIVACY_SETTING_ANCHORS } from './privacy-search'
import { useTranslate } from '@/i18n/use-translate'
import { openAppHttpLink } from '@/lib/browser/navigation/app-http-link-open'
import { SettingsGroup } from '../section-layout/SettingsGroup'
import { appStoreActions } from '@/store/actions'

export type EnvBlockedReason = 'do_not_track' | 'orca_disabled' | 'ci'
export type BlockedReason = { kind: 'env'; reason: EnvBlockedReason }

type PrivacyPaneProps = {
  settings: GlobalSettings
}

const PRIVACY_PANE_BLOCKED_HELPER_ID = 'privacy-pane-blocked-helper'

export function isEnvBlocked(consent: TelemetryConsentState | null): consent is {
  effective: 'disabled'
  reason: EnvBlockedReason
} {
  return (
    consent?.effective === 'disabled' &&
    (consent.reason === 'do_not_track' ||
      consent.reason === 'orca_disabled' ||
      consent.reason === 'ci')
  )
}

export function envVarNameForReason(reason: EnvBlockedReason): string {
  if (reason === 'do_not_track') {
    return 'DO_NOT_TRACK'
  }
  if (reason === 'orca_disabled') {
    return 'AGENT_LOFT_TELEMETRY_DISABLED'
  }
  return 'CI'
}

export function computeBlockedReason(consent: TelemetryConsentState | null): BlockedReason | null {
  if (isEnvBlocked(consent)) {
    return { kind: 'env', reason: consent.reason }
  }
  return null
}

export function PrivacyPane({ settings }: PrivacyPaneProps): React.JSX.Element {
  const t = useTranslate()
  const [consent, setConsent] = useState<TelemetryConsentState | null>(null)
  const [inFlight, setInFlight] = useState(false)
  const mountedRef = useMountedRef()
  const fetchSettings = appStoreActions.fetchSettings

  useEffect(() => {
    let stale = false
    void getConsentState().then((state) => {
      if (!stale) {
        setConsent(state)
      }
    })
    return () => {
      stale = true
    }
  }, [settings.telemetry?.optedIn])

  const blocked = computeBlockedReason(consent)
  // Desktop startup forces telemetry off even when the bridge cannot report consent.
  // Preserve explicit reasons and leave genuine pending consent alone in development and on web.
  const displayReason =
    blocked?.reason ?? (!import.meta.env.DEV && !isWebClientLocation() ? 'version' : null)
  const toggleChecked = settings.telemetry?.optedIn === true

  const handleToggle = async (): Promise<void> => {
    if (blocked || inFlight) {
      return
    }
    setInFlight(true)
    try {
      await telemetrySetOptIn(!toggleChecked)
      await fetchSettings()
    } finally {
      if (mountedRef.current) {
        setInFlight(false)
      }
    }
  }

  return (
    <SettingsGroup id={PRIVACY_SETTING_ANCHORS.overview}>
      <div
        id={PRIVACY_SETTING_ANCHORS.usageData}
        data-settings-row=""
        className="flex items-center justify-between gap-4 py-2"
      >
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <ShieldCheck className="size-4" />
            <Label>{t('auto.components.settings.PrivacyPane.fe904ac984', 'Usage telemetry')}</Label>
          </div>
          <p className="text-xs text-muted-foreground">
            {consent && !displayReason
              ? t(
                  'auto.components.settings.PrivacyPane.8bfdd23a88',
                  'Anonymous feature usage and error counts'
                )
              : null}{' '}
            <button
              type="button"
              className="underline underline-offset-2 hover:text-foreground"
              onClick={(event) => openAppHttpLink(PRIVACY_URL, { event })}
            >
              {t('auto.components.settings.PrivacyPane.77410e0566', 'Privacy policy')}
            </button>
          </p>
        </div>
        <Switch
          checked={consent !== null && !displayReason && toggleChecked}
          aria-label={t('auto.components.settings.PrivacyPane.fe904ac984', 'Usage telemetry')}
          aria-describedby={displayReason ? PRIVACY_PANE_BLOCKED_HELPER_ID : undefined}
          disabled={!consent || displayReason !== null || inFlight}
          onCheckedChange={() => void handleToggle()}
        />
      </div>

      {displayReason ? (
        <BlockedHelper reason={displayReason} id={PRIVACY_PANE_BLOCKED_HELPER_ID} />
      ) : null}
      <PrivacyDiagnosticsSection />
    </SettingsGroup>
  )
}

function BlockedHelper({
  reason,
  id
}: {
  reason: EnvBlockedReason | 'version'
  id: string
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <div id={id} className="pb-2 text-xs text-muted-foreground">
      {reason === 'do_not_track' ? <code>DO_NOT_TRACK</code> : null}{' '}
      {reason === 'ci'
        ? t('auto.components.settings.PrivacyPane.e3970bbbf5', 'Telemetry is disabled in CI.')
        : import.meta.env.DEV
          ? t('auto.components.settings.PrivacyPane.79a0f3c16c', 'Telemetry is disabled.')
          : t(
              'auto.components.settings.PrivacyPane.36e0e2e63b',
              'Telemetry is disabled in this version.'
            )}
    </div>
  )
}
