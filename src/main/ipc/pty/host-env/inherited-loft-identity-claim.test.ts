import { afterEach, expect, it, vi } from 'vitest'
import { markCliProcess } from '../../../../shared/runtime/cli-process-marker'

afterEach(() => {
  delete (globalThis as Record<symbol, unknown>)[Symbol.for('agent-loft.cli-process')]
  vi.unstubAllEnvs()
  vi.resetModules()
})

function stubPaneKey(): void {
  vi.stubEnv('AGENT_LOFT_PANE_KEY', 'tab:leaf')
  vi.stubEnv('ORCA_PANE_KEY', 'tab:leaf')
}

it('drops an inherited pane key in host processes', async () => {
  stubPaneKey()
  await import('./inherited-loft-identity-claim')
  expect(process.env.AGENT_LOFT_PANE_KEY).toBeUndefined()
  expect(process.env.ORCA_PANE_KEY).toBeUndefined()
})

it('keeps the caller pane key in the CLI, which claude-teams needs', async () => {
  markCliProcess()
  stubPaneKey()
  await import('./inherited-loft-identity-claim')
  expect(process.env.AGENT_LOFT_PANE_KEY).toBe('tab:leaf')
  expect(process.env.ORCA_PANE_KEY).toBe('tab:leaf')
})
