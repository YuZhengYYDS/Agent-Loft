import type { MessageBoxOptions } from 'electron'
import { expect, it, vi } from 'vitest'
import { createInstalledBundleQuitPrompt } from './installed-bundle-replaced-prompt'

vi.mock('../../i18n/main-i18n', () => ({
  translateMain: (_key: string, fallback: string) => fallback
}))

function setup(response: number) {
  const showMessageBox = vi.fn((_options: MessageBoxOptions) =>
    Promise.resolve({ response, checkboxChecked: false })
  )
  const quit = vi.fn()
  const offerQuit = createInstalledBundleQuitPrompt({
    readChange: () =>
      Promise.resolve({ changed: true, runningVersion: '1.7.0', installedVersion: '1.7.1' }),
    isQuitting: () => false,
    showMessageBox,
    quit,
    recordBreadcrumb: () => undefined
  })
  return { showMessageBox, quit, offerQuit }
}

it('asks to quit, never to relaunch, and quits on the first button', async () => {
  const { showMessageBox, quit, offerQuit } = setup(0)
  expect(await offerQuit()).toBe(true)
  expect(quit).toHaveBeenCalledTimes(1)
  expect(showMessageBox.mock.calls[0]?.[0].buttons).toEqual(['Quit Agent Loft', 'Later'])
  expect(showMessageBox.mock.calls[0]?.[0].detail).toMatch(/open it again/)
})

it('shows once per run: after Later, later renderer crashes and relaunch requests ask nothing', async () => {
  const { showMessageBox, quit, offerQuit } = setup(1)
  expect(await offerQuit()).toBe(false)
  expect(await offerQuit()).toBe(false)
  expect(await offerQuit()).toBe(false)
  expect(showMessageBox).toHaveBeenCalledTimes(1)
  expect(quit).not.toHaveBeenCalled()
})
