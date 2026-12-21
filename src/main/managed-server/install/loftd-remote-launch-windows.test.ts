import { describe, expect, it } from 'vitest'
import {
  LEGACY_LOFTD_ARGS_FLAG,
  LEGACY_LOFTD_LAUNCH_REPORT_MARKER
} from '../../../shared/legacy/orca-persisted-names'
import { getRemoteHostPlatform } from '../../ssh/remote-host/ssh-remote-platform'
import {
  hasWindowsLoftdLaunchReport,
  readWindowsLoftdLaunchReport,
  windowsLoftdLaunchCommand
} from './loftd-remote-launch-windows'

const SPEC = {
  remoteInstallDir: 'C:\\loftd',
  nodePath: 'C:\\node.exe',
  fullVersion: '1.7.1',
  userDataDir: 'C:\\data',
  bindHost: '127.0.0.1',
  port: 6800,
  activationRoot: 'C:\\act'
}

describe('Windows loftd launches reach servers of any version', () => {
  it('sends the argument separator a 1.7.x server parses', () => {
    const command = windowsLoftdLaunchCommand(
      getRemoteHostPlatform('win32-x64'),
      SPEC,
      'C:\\node.exe',
      'C:\\entry.js'
    )
    expect(command).toContain(LEGACY_LOFTD_ARGS_FLAG)
    expect(command).not.toContain('--loftd-args')
  })

  it.each([LEGACY_LOFTD_LAUNCH_REPORT_MARKER, 'AGENT_LOFT_LOFTD_LAUNCH'])(
    'reads the %s report line',
    (marker) => {
      const output = `${marker} {"method":"breakaway","pid":42,"inJob":false}\n`
      expect(hasWindowsLoftdLaunchReport(output)).toBe(true)
      expect(readWindowsLoftdLaunchReport(output)).toBe(42)
    }
  )
})
