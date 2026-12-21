import { describe, expect, it } from 'vitest'
import { removalKeys } from '../../../shared/loft-env'
import { LOFTD_SERVER_LAUNCH_ENV_KEYS } from '../../../shared/remote-runtime/serve-supervisor/loftd-server-launch-env'
import { getRemoteHostPlatform } from '../../ssh/remote-host/ssh-remote-platform'
import { loftdLaunchCommand } from './loftd-remote-launch'
import { windowsLoftdLaunchCommand } from './loftd-remote-launch-windows'

const SPEC = {
  remoteInstallDir: '/home/u/.agent-loft-remote/slot',
  nodePath: '/usr/bin/node',
  fullVersion: '1.7.1',
  userDataDir: '/home/u/data root',
  bindHost: '127.0.0.1',
  port: 6800,
  activationRoot: '/home/u/act'
}

// What a 1.7.1 server resolves from the launch env (orcad-app-paths.ts, orcad-managed-idle-exit.ts).
function read171Env(command: string): { userData: string | undefined; managed: boolean } {
  const env = new Map(
    [...command.matchAll(/(?:^|[ ;{])([A-Z][A-Z0-9_]*)='([^']*)'/g)].map((m) => [m[1], m[2]])
  )
  return {
    userData: env.get('ORCA_USER_DATA'),
    managed: Boolean(
      env.get('AGENT_LOFT_ORCAD_MANAGED_ACTIVATION_ROOT') ??
      env.get('ORCA_ORCAD_MANAGED_ACTIVATION_ROOT')
    )
  }
}

// A 1.7.1 server reads these and not the AGENT_LOFT_ spellings 1.8.0 now writes.
describe('a launch that may reach a 1.7.x server carries the old env spellings', () => {
  it('POSIX nohup launch', () => {
    const command = loftdLaunchCommand(getRemoteHostPlatform('linux-x64'), SPEC)
    expect(read171Env(command)).toEqual({ userData: '/home/u/data root', managed: true })
    expect(command).toContain("ORCA_USER_DATA='/home/u/data root'")
    expect(command).toContain("AGENT_LOFT_USER_DATA='/home/u/data root'")
    expect(command).toContain("ORCA_ORCAD_MANAGED_ACTIVATION_ROOT='/home/u/act'")
    expect(command).toContain("AGENT_LOFT_LOFTD_MANAGED_ACTIVATION_ROOT='/home/u/act'")
  })

  it('WSL setsid launch, with the host env the transport passes', () => {
    const command = loftdLaunchCommand(getRemoteHostPlatform('linux-x64'), SPEC, 'setsid', [
      ['AGENT_LOFT_WSL_DISTRO_GUID', '{abc}'],
      ['AGENT_LOFT_LOFTD_IDLE_TIMEOUT_MS', '300000']
    ])
    for (const assignment of [
      'AGENT_LOFT_WSL_LOFTD_HOST=1',
      'ORCA_WSL_ORCAD_HOST=1',
      "ORCA_WSL_DISTRO_GUID='{abc}'",
      "ORCA_ORCAD_IDLE_TIMEOUT_MS='300000'",
      "AGENT_LOFT_LOFTD_IDLE_TIMEOUT_MS='300000'"
    ]) {
      expect(command).toContain(assignment)
    }
  })

  it('Windows launch', () => {
    const command = windowsLoftdLaunchCommand(
      getRemoteHostPlatform('win32-x64'),
      { ...SPEC, userDataDir: 'C:\\data', activationRoot: 'C:\\act' },
      'C:\\node.exe',
      'C:\\entry.js'
    )
    expect(command).toContain('ORCA_USER_DATA=C:\\data')
    expect(command).toContain('ORCA_ORCAD_MANAGED_ACTIVATION_ROOT=C:\\act')
    expect(command).toContain('AGENT_LOFT_USER_DATA=C:\\data')
  })

  it('panes of the server scrub both spellings', () => {
    const scrubbed = removalKeys([...LOFTD_SERVER_LAUNCH_ENV_KEYS])
    expect(scrubbed).toEqual(
      expect.arrayContaining([
        'ORCA_ORCAD_MANAGED_ACTIVATION_ROOT',
        'ORCA_ORCAD_IDLE_TIMEOUT_MS',
        'ORCA_WSL_ORCAD_HOST',
        'ORCA_WSL_DISTRO_GUID',
        'AGENT_LOFT_WSL_LOFTD_HOST'
      ])
    )
  })
})
