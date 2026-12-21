import { describe, expect, it } from 'vitest'
import { LOFTD_WINDOWS_BREAKAWAY_CONTRACT } from '../../../shared/remote-runtime/loftd-lifecycle/windows-breakaway-launch'
import { parseWindowsBreakawayLaunchRequest } from './windows-breakaway-launcher'

const OWN = ['--windows-breakaway-launch', '--stdout-file', 'o.log', '--stderr-file', 'e.log']

describe('the loftd breakaway launcher keeps its pre-1.8.0 argument flag', () => {
  it('hands everything after the new or the old flag to the program', () => {
    for (const flag of ['--loftd-args', '--orcad-args']) {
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
