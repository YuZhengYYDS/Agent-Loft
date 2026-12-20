import { test } from '../desktop/electron-fixtures/loft-app'
import { expect } from '@stablyai/playwright-test'
import {
  configureGoldenStubAgent,
  getGoldenStubAgentLaunchEnv,
  launchGoldenStubAgentFromNewTab
} from './golden-stub-agent'
import {
  ensureTerminalVisible,
  waitForActiveWorktree,
  waitForSessionReady
} from '../desktop/renderer-probes/store'
import { focusActiveTerminalInput } from '../terminal/input/terminal'
import { getTerminalContent } from '../terminal/layout/terminal-pane-identity'

test.use({ launchEnv: getGoldenStubAgentLaunchEnv() })

test('launches an agent TUI with a live multiline composer', async ({ loftPage }) => {
  await waitForSessionReady(loftPage)
  await waitForActiveWorktree(loftPage)
  await ensureTerminalVisible(loftPage)
  await configureGoldenStubAgent(loftPage)
  await launchGoldenStubAgentFromNewTab(loftPage)

  const activeTab = loftPage.locator('[data-testid="sortable-tab"][data-active="true"]')
  await expect(activeTab).toHaveAttribute('data-tab-title', /Codex|Golden Stub Agent/i)

  await focusActiveTerminalInput(loftPage)
  await loftPage.keyboard.type('hello from e2e')
  await loftPage.keyboard.press('Shift+Enter')
  await loftPage.keyboard.type('second line')

  await expect
    .poll(() => getTerminalContent(loftPage), { timeout: 10_000 })
    .toContain('> hello from e2e\r\n  second line')
  expect(await getTerminalContent(loftPage)).not.toContain('GOLDEN_STUB_AGENT_SUBMITTED')
})
