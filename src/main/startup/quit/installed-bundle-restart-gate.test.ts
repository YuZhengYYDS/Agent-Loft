import { expect, it } from 'vitest'
import { createInstalledBundleRestartGate } from './installed-bundle-restart-gate'

function setup({ replaced = true, quit = true }: { replaced?: boolean; quit?: boolean } = {}) {
  const counts = { offers: 0, resumes: 0 }
  const gate = createInstalledBundleRestartGate({
    isInstalledBundleReplaced: () => Promise.resolve(replaced),
    isQuitting: () => false,
    offerQuit: () => {
      counts.offers += 1
      return Promise.resolve(quit)
    },
    recordRendererExitBreadcrumb: () => undefined
  })
  gate.onReloadHoldReleased(() => {
    counts.resumes += 1
  })
  return { gate, counts }
}

it('offers to quit, never to relaunch, and holds reloads until the quit lands or is vetoed', async () => {
  const { gate, counts } = setup()
  await Promise.all([gate.onRendererExit(), gate.onRendererExit()])
  expect(counts).toEqual({ offers: 1, resumes: 0 })
  expect(gate.isReloadSuppressed()).toBe(true)

  gate.onQuitAborted()
  expect(gate.isReloadSuppressed()).toBe(false)
  expect(counts.resumes).toBe(1)
})

it('hands recovery back on Later, and leaves an unchanged bundle to reload recovery', async () => {
  const later = setup({ quit: false })
  await later.gate.onRendererExit()
  expect(later.counts).toEqual({ offers: 1, resumes: 1 })
  expect(later.gate.isReloadSuppressed()).toBe(false)

  const unchanged = setup({ replaced: false })
  await unchanged.gate.onRendererExit()
  expect(unchanged.counts).toEqual({ offers: 0, resumes: 0 })
  expect(unchanged.gate.isReloadSuppressed()).toBe(false)
})
