import { test } from '../desktop/electron-fixtures/loft-app'
import { expect } from '@stablyai/playwright-test'
import {
  configureGoldenStubAgent,
  getGoldenStubAgentLaunchEnv,
  GOLDEN_STUB_EXIT_MARKER,
  launchGoldenStubAgentFromNewTab
} from './golden-stub-agent'
import {
  ensureTerminalVisible,
  waitForActiveWorktree,
  waitForSessionReady
} from '../desktop/renderer-probes/store'
import { waitForRestoredTerminalInputReady } from '../terminal/readiness/restored-terminal-input-readiness'
import { focusActiveTerminalInput, waitForActivePanePtyId } from '../terminal/input/terminal'
import { waitForTerminalOutput } from '../terminal/layout/terminal-pane-operations'
import { createTerminalTabFromMenu } from '../terminal/layout/terminal-tab-menu'

test.use({ launchEnv: getGoldenStubAgentLaunchEnv() })

// Split the marker so terminal input echo cannot impersonate successful shell execution.
function buildSplitMarkerEcho(prefix: string, suffix: string): { command: string; marker: string } {
  const command =
    process.platform === 'win32'
      ? `Write-Output ('${prefix}' + '${suffix}')`
      : `echo "${prefix}""${suffix}"`
  return { command, marker: `${prefix}${suffix}` }
}

test('opens a clean live shell after an agent exits', async ({ loftPage }) => {
  await waitForSessionReady(loftPage)
  await waitForActiveWorktree(loftPage)
  await ensureTerminalVisible(loftPage)
  await configureGoldenStubAgent(loftPage)
  await launchGoldenStubAgentFromNewTab(loftPage)

  await loftPage.keyboard.type('exit')
  await loftPage.keyboard.press('Enter')
  await waitForTerminalOutput(loftPage, GOLDEN_STUB_EXIT_MARKER, 15_000)

  const tabsBeforeShell = await loftPage.locator('[data-testid="sortable-tab"]').count()
  await createTerminalTabFromMenu(loftPage)
  await expect(loftPage.locator('[data-testid="sortable-tab"]')).toHaveCount(tabsBeforeShell + 1)
  const shellPtyId = await waitForActivePanePtyId(loftPage)
  // A bound pane can precede transport readiness; wait or marker keystrokes may be dropped.
  expect(await waitForRestoredTerminalInputReady(loftPage, shellPtyId)).toBe(true)

  const afterAgent = buildSplitMarkerEcho('after-', 'agent')
  await focusActiveTerminalInput(loftPage)
  await loftPage.keyboard.type(afterAgent.command)
  await loftPage.keyboard.press('Enter')
  await waitForTerminalOutput(loftPage, afterAgent.marker, 15_000)

  const afterShiftEnter = buildSplitMarkerEcho('after-shift-', 'enter')
  await loftPage.keyboard.press('Shift+Enter')
  await loftPage.keyboard.type(afterShiftEnter.command)
  await loftPage.keyboard.press('Enter')
  await waitForTerminalOutput(loftPage, afterShiftEnter.marker, 15_000)
  await expect(loftPage.locator('[data-testid="sortable-tab"]')).toHaveCount(tabsBeforeShell + 1)
})
