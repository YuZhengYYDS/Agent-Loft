// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, it, expect, vi } from 'vitest'
import { LoftReleaseNotice } from './LoftReleaseNotice'

const state = vi.hoisted(() => ({ tag: 'v2.0.0', dismissed: '', dismiss: vi.fn() }))
vi.mock('@/store/index', () => ({
  useAppStore: { getState: () => ({ dismissUpdate: state.dismiss }) }
}))
vi.mock('@/app-shell/chrome/desktop-window-chrome', () => ({
  isPairedWebClientWindow: () => false
}))
vi.mock('@/store/use-app-store-keys', () => ({
  useAppStoreKey: (key: string, select: (row: unknown) => unknown) =>
    key === 'updateStatus' ? select({ state: 'idle', loftTag: state.tag }) : state.dismissed
}))
vi.mock('@/i18n/use-translate', () => ({ useTranslate: () => (key: string) => key }))
afterEach(cleanup)
it('dismisses this version in the sidebar while leaving About usable', () => {
  const view = render(<LoftReleaseNotice sidebar />)
  const button = screen.getByRole('button', { name: 'loftRelease.notice' })
  expect(button.getAttribute('data-loft-release')).toBe('v2.0.0')
  expect(button.getAttribute('href')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'loftRelease.dismiss' }))
  expect(state.dismiss).toHaveBeenCalledExactlyOnceWith('v2.0.0')
  state.dismissed = state.tag
  view.rerender(<LoftReleaseNotice sidebar />)
  expect(screen.queryByRole('status')).toBeNull()
  view.rerender(<LoftReleaseNotice />)
  expect(screen.getByRole('status')).toBeTruthy()
  state.tag = 'v2.0.1'
  view.rerender(<LoftReleaseNotice sidebar />)
  expect(screen.getByRole('status')).toBeTruthy()
})
