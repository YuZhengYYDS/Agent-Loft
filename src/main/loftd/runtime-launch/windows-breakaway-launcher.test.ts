import {
  LEGACY_LOFTD_ARGS_FLAG,
  LEGACY_LOFTD_LAUNCH_REPORT_MARKER
} from '../../../shared/legacy/orca-persisted-names'
import { describe, expect, it } from 'vitest'
import {
  formatWindowsBreakawayLaunchReport,
  LOFTD_WINDOWS_BREAKAWAY_CONTRACT
} from '../../../shared/remote-runtime/loftd-lifecycle/windows-breakaway-launch'
import { parseWindowsBreakawayLaunchRequest } from './windows-breakaway-launcher'

const OWN = ['--windows-breakaway-launch', '--stdout-file', 'o.log', '--stderr-file', 'e.log']

describe('the loftd breakaway launcher keeps its pre-1.8.0 argument flag', () => {
  it('hands everything after the new or the old flag to the program', () => {
    for (const flag of ['--loftd-args', LEGACY_LOFTD_ARGS_FLAG]) {
      expect(
        parseWindowsBreakawayLaunchRequest(LOFTD_WINDOWS_BREAKAWAY_CONTRACT, [
          'loftd.exe',
          ...OWN,
          flag,
          '--json',
          '--port',
          '1'
        ])
      ).toMatchObject({ stdoutPath: 'o.log', programArgs: ['--json', '--port', '1'] })
    }
  })
})

describe('the loftd breakaway launcher prints a report line for each build', () => {
  it('prints the 1.7.x marker next to the new one', () => {
    const lines = formatWindowsBreakawayLaunchReport(LOFTD_WINDOWS_BREAKAWAY_CONTRACT, {
      method: 'wmi'
    }).split('\n')
    expect(lines).toEqual([
      'AGENT_LOFT_LOFTD_LAUNCH {"method":"wmi"}',
      `${LEGACY_LOFTD_LAUNCH_REPORT_MARKER} {"method":"wmi"}`
    ])
  })
})
