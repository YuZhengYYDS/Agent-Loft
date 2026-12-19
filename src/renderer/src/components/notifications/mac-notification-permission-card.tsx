import { useEffect, useId, useRef, useState } from 'react'
import { BellRing, Check, Settings, TriangleAlert } from 'lucide-react'
import type { NotificationDeliveryProbeResult } from '../../../../shared/notifications/notification-settings-types'
import { sendNotificationSettingsTestNotification } from './notification-test-delivery'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'

export type MacNotificationPermissionState =
  | 'checking'
  | 'awaiting-permission'
  | 'enabled'
  | 'blocked'

const MAC_PROBE_POLL_INTERVAL_MS = 2500
// Bound polling to about three minutes so abandoned onboarding cannot probe forever.
const MAC_PROBE_POLL_MAX_ATTEMPTS = 72

export function resolveMacNotificationPermissionState(
  probe: NotificationDeliveryProbeResult,
  promptedBefore: boolean
): MacNotificationPermissionState | null {
  if (probe.state === 'unsupported') {
    return null
  }
  if (probe.state === 'delivered') {
    return 'enabled'
  }
  if (probe.state === 'awaiting-decision') {
    return 'awaiting-permission'
  }
  // Fallback probes trigger the first permission dialog; initial nondelivery means unanswered, not denied.
  return probe.authoritative || promptedBefore ? 'blocked' : 'awaiting-permission'
}

export function useMacNotificationPermissionState(enabled: boolean = true) {
  const t = useTranslate()
  const feedbackId = useId()
  const [testFailed, setTestFailed] = useState(false)
  // Order evidence by request start, so a late test cannot overwrite a newer poll or vice versa.
  const sequence = useRef(0)
  const applied = useRef(0)
  const latestTest = useRef(0)
  const [macPermissionState, setMacPermissionState] =
    useState<MacNotificationPermissionState | null>(null)

  function apply(id: number, state: MacNotificationPermissionState | null): void {
    if (id > applied.current) {
      applied.current = id
      setMacPermissionState(state)
    }
  }

  async function sendTest(
    settings: Parameters<typeof sendNotificationSettingsTestNotification>[0],
    volume: number
  ): Promise<void> {
    const id = ++sequence.current
    latestTest.current = id
    setTestFailed(false)
    const outcome = await sendNotificationSettingsTestNotification(
      settings,
      volume,
      macPermissionState !== null ? { suppressSystemPermissionToasts: true } : undefined
    )
    if (latestTest.current !== id || macPermissionState === null) return
    if (outcome === 'delivered') apply(id, 'enabled')
    if (outcome === 'denied') apply(id, 'blocked')
    if (outcome === 'not-determined') apply(id, 'awaiting-permission')
    setTestFailed(outcome === 'not-displayed' || outcome === 'not-determined')
  }

  useEffect(() => {
    // When app notifications are off, hide permission status and skip polling to avoid contradictory enabled feedback.
    if (!enabled) {
      setTestFailed(false)
      setMacPermissionState(null)
      return
    }
    let cancelled = false
    let pollTimer: ReturnType<typeof setTimeout> | null = null
    let pollAttempts = 0

    function schedulePoll(promptedBefore: boolean): void {
      if (cancelled || pollAttempts >= MAC_PROBE_POLL_MAX_ATTEMPTS) {
        return
      }
      pollTimer = setTimeout(() => {
        pollAttempts += 1
        const id = ++sequence.current
        void window.api.notifications.probeDelivery({ force: true }).then((probe) => {
          if (cancelled) {
            return
          }
          apply(id, resolveMacNotificationPermissionState(probe, promptedBefore))
          // Authoritative reads are silent and keep tracking Settings; fallback probes emit banners, so stop after delivery.
          if (probe.authoritative || probe.state !== 'delivered') {
            schedulePoll(promptedBefore)
          }
        })
      }, MAC_PROBE_POLL_INTERVAL_MS)
    }

    void (async () => {
      const status = await window.api.notifications.getPermissionStatus()
      if (cancelled) {
        return
      }
      if (status.platform !== 'darwin' || !status.supported) {
        return
      }
      setMacPermissionState('checking')
      // Read requested before probing so fresh-install dialogs show awaiting permission instead of blocked.
      const id = ++sequence.current
      const probe = await window.api.notifications.probeDelivery()
      if (cancelled) {
        return
      }
      const resolved = resolveMacNotificationPermissionState(probe, status.requested)
      apply(id, resolved)
      if (resolved !== null && (probe.authoritative || resolved !== 'enabled')) {
        schedulePoll(status.requested)
      }
    })()

    return () => {
      cancelled = true
      latestTest.current = 0
      if (pollTimer) {
        clearTimeout(pollTimer)
      }
    }
  }, [enabled])

  const testFeedback =
    macPermissionState !== null ? (
      <span
        id={feedbackId}
        role="status"
        className={testFailed ? 'text-[13px] text-muted-foreground' : 'sr-only'}
      >
        {testFailed &&
          t(
            'auto.components.settings.notification.settings.copy.macFailureTitle',
            'macOS did not show the notification'
          )}
      </span>
    ) : null
  return {
    macPermissionState,
    sendTest,
    testFeedback,
    testDescription: testFailed && testFeedback ? feedbackId : undefined
  }
}

export function MacNotificationPermissionCard({
  state
}: {
  state: MacNotificationPermissionState | null
}): React.JSX.Element | null {
  const t = useTranslate()
  if (state === 'checking') {
    return (
      <section className="rounded-lg border border-border px-4 py-3.5 text-[13px] text-muted-foreground">
        {t(
          'auto.components.onboarding.NotificationStep.56b836215c',
          'Checking notification permission…'
        )}
      </section>
    )
  }

  if (state === 'enabled') {
    return (
      <section className="flex items-start gap-3 rounded-lg border border-border px-4 py-3.5">
        <Check className="mt-0.5 size-4 shrink-0 text-foreground" />
        <div className="min-w-0 space-y-0.5">
          <div className="text-sm font-medium text-foreground">
            {t(
              'auto.components.onboarding.NotificationStep.fd84d3e9b8',
              'Notifications are enabled'
            )}
          </div>
          <p className="text-[13px] leading-relaxed text-muted-foreground">
            {t(
              'auto.components.onboarding.NotificationStep.4f7bce5644',
              'macOS will alert you when agents finish or terminals need attention.'
            )}
          </p>
        </div>
      </section>
    )
  }

  if (state === 'awaiting-permission') {
    return (
      <section className="rounded-lg border border-border px-4 py-3.5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 items-start gap-3">
            <BellRing className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
            <div className="min-w-0 space-y-0.5">
              <div className="text-sm font-medium text-foreground">
                {t(
                  'auto.components.onboarding.NotificationStep.95d99b52fa',
                  'Allow notifications for Agent Loft'
                )}
              </div>
              <p className="max-w-[58ch] text-[13px] leading-relaxed text-muted-foreground">
                {t(
                  'auto.components.onboarding.mac.notification.permission.card.f696515944',
                  'Click Allow in the macOS dialog.'
                )}
              </p>
            </div>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="gap-2"
            onClick={() => void window.api.notifications.openSystemSettings()}
          >
            <Settings className="size-3.5" />
            {t('auto.components.onboarding.NotificationStep.4f6a1da718', 'Open System Settings')}
          </Button>
        </div>
      </section>
    )
  }

  if (state === 'blocked') {
    return (
      <section role="alert" className="rounded-lg border border-status-warning-border px-4 py-3.5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 items-start gap-3">
            <TriangleAlert className="mt-0.5 size-4 shrink-0 text-status-warning" />
            <div className="min-w-0 space-y-0.5">
              <div className="text-sm font-medium text-foreground">
                {t(
                  'auto.components.onboarding.NotificationStep.90b5d2e363',
                  'macOS is not delivering Agent Loft notifications'
                )}
              </div>
              <p className="max-w-[58ch] text-[13px] leading-relaxed text-muted-foreground">
                {t(
                  'auto.components.onboarding.mac.notification.permission.card.721d2bedb6',
                  'Turn on Allow notifications for Agent Loft in System Settings.'
                )}
              </p>
            </div>
          </div>
          <Button
            type="button"
            size="sm"
            className="gap-2"
            onClick={() => void window.api.notifications.openSystemSettings()}
          >
            <Settings className="size-3.5" />
            {t('auto.components.onboarding.NotificationStep.4f6a1da718', 'Open System Settings')}
          </Button>
        </div>
      </section>
    )
  }

  return null
}
