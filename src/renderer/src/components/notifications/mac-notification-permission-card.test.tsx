// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getDefaultNotificationSettings } from '../../../../shared/notifications/notification-settings-defaults'
import type { GlobalSettings } from '../../../../shared/settings/global-settings-types'
import { NotificationStep } from '../onboarding/NotificationStep'
import { NotificationsPane } from '../settings/notifications/NotificationsPane'

vi.mock('@/i18n/use-translate', () => ({ useTranslate: () => (_: string, text: string) => text }))
vi.mock('@/i18n/i18n', () => ({ translate: (_: string, text: string) => text }))
vi.mock('sonner', () => ({ toast: {} }))
vi.mock('@/store/index', () => ({
  useAppStore: { getState: () => ({ recordFeatureInteraction: vi.fn() }) }
}))
vi.mock('./notification-sound-options', () => ({ getNotificationSoundOptions: () => [] }))
vi.mock('../ui/select', () => ({
  Select: () => null,
  SelectContent: () => null,
  SelectItem: () => null,
  SelectSeparator: () => null,
  SelectTrigger: () => null,
  SelectValue: () => null
}))
vi.mock('../settings/section-layout/SettingsGroup', () => ({
  SettingsGroup: ({ children }: React.PropsWithChildren) => children
}))
vi.mock('../settings/notifications/NotificationSettingToggle', () => ({
  NotificationSettingToggle: () => null
}))
vi.mock('../settings/notifications/NotificationHostToggles', () => ({
  NotificationHostToggles: () => null
}))
vi.mock('../settings/notifications/NotificationSoundSection', () => ({
  NotificationSoundSection: () => null
}))
vi.mock('../settings/notifications/PerfNoticeToggles', () => ({ PerfNoticeToggles: () => null }))

const waiting = { state: 'awaiting-decision', authoritative: true }
const blocked = { state: 'blocked', authoritative: true }
const allowed = { state: 'delivered', authoritative: true }
const failed = { delivered: false, reason: 'blocked-by-system' }
const probeDelivery = vi.fn()
const dispatch = vi.fn()
let root: Root
let host: HTMLDivElement
let requested: boolean

beforeEach(() => {
  vi.useFakeTimers()
  requested = false
  probeDelivery.mockReset().mockResolvedValue(waiting)
  dispatch.mockReset().mockResolvedValue(failed)
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('api', {
    notifications: {
      getPermissionStatus: async () => ({ platform: 'darwin', supported: true, requested }),
      probeDelivery,
      dispatch
    }
  })
  host = document.createElement('div')
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe.each([{ Component: NotificationStep }, { Component: NotificationsPane }])(
  '$Component.name',
  ({ Component }) => {
    async function render(enabled = true): Promise<void> {
      const settings = {
        notifications: { ...getDefaultNotificationSettings(), enabled }
      } as GlobalSettings
      await act(async () => root.render(<Component settings={settings} updateSettings={vi.fn()} />))
    }
    async function tick(count = 1): Promise<void> {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(2500 * count)
      })
    }
    async function testDelivery(): Promise<void> {
      const button = Array.from(host.querySelectorAll('button')).find(
        (node) => node.textContent === 'Send test notification'
      )
      await act(async () => button!.click())
    }
    const alert = () => host.querySelector('[role="alert"]')
    const awaiting = () => expect(host.textContent).toContain('Click Allow')
    const enabled = () => expect(host.textContent).toContain('Notifications are enabled')

    it.each([false, true])('shows immediate denial with requested=%s', async (prior) => {
      requested = prior
      probeDelivery.mockResolvedValue(blocked)
      await render()
      expect(alert()).toBeTruthy()
    })

    it.each([false, true])('uses requested=%s only for fallback nondelivery', async (prior) => {
      requested = prior
      probeDelivery.mockResolvedValue({ ...blocked, authoritative: false })
      await render()
      if (prior) expect(alert()).toBeTruthy()
      else awaiting()
      probeDelivery.mockResolvedValue({ ...allowed, authoritative: false })
      await tick(3)
      enabled()
      expect(probeDelivery).toHaveBeenCalledTimes(2)
    })

    it('tracks decisions on repeated polls after the first prompt', async () => {
      await render()
      awaiting()
      probeDelivery.mockResolvedValue(blocked)
      await tick()
      expect(alert()).toBeTruthy()
      await tick(2)
      expect(alert()).toBeTruthy()
      probeDelivery.mockResolvedValueOnce(waiting).mockResolvedValue(allowed)
      await tick()
      awaiting()
      await tick()
      enabled()
    })

    it('separates display failure from permission during polling', async () => {
      await render()
      dispatch.mockResolvedValueOnce({ ...failed, authorization: 'not-determined' })
      await testDelivery()
      awaiting()
      expect(dispatch).toHaveBeenCalledOnce()
      expect(probeDelivery).toHaveBeenCalledOnce()
    })

    it('keeps ambiguous failures neutral after the final poll', async () => {
      await render()
      await tick(75)
      await testDelivery()
      awaiting()
      dispatch.mockResolvedValueOnce({ ...failed, reason: 'not-displayed' })
      await testDelivery()
      awaiting()
      const feedback = host.querySelector('[role="status"]')
      expect(feedback?.textContent).toContain('did not show')
      expect(host.querySelector('button[aria-describedby]')?.getAttribute('aria-describedby')).toBe(
        feedback?.id
      )
      dispatch.mockResolvedValueOnce({ ...failed, authorization: 'denied' })
      await testDelivery()
      expect(alert()).toBeTruthy()
      dispatch.mockResolvedValueOnce({ delivered: true })
      await testDelivery()
      enabled()
      await testDelivery()
      enabled()
      expect(dispatch).toHaveBeenCalledTimes(5)
      expect(probeDelivery).toHaveBeenCalledTimes(73)
    })

    it('ignores a late initial probe after a newer explicit denial', async () => {
      let finish!: (result: unknown) => void
      probeDelivery.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finish = resolve
          })
      )
      await render()
      dispatch.mockResolvedValueOnce({ ...failed, authorization: 'denied' })
      await testDelivery()
      expect(alert()).toBeTruthy()
      await act(async () => finish(allowed))
      expect(alert()).toBeTruthy()
      expect(probeDelivery).toHaveBeenCalledOnce()
    })

    it('ignores an older test after a new poll or disabling notifications', async () => {
      await render()
      let finish!: (result: unknown) => void
      dispatch.mockImplementation(
        () =>
          new Promise((resolve) => {
            finish = resolve
          })
      )
      await testDelivery()
      probeDelivery.mockResolvedValue(blocked)
      await tick()
      await act(async () => finish({ delivered: true }))
      expect(alert()).toBeTruthy()
      await testDelivery()
      await render(false)
      await act(async () => finish({ delivered: true }))
      expect(host.textContent).not.toContain('Notifications are enabled')
    })
  }
)
