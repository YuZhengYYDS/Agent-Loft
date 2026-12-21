import { spawnSync } from 'node:child_process'
import { describe, expect, it } from 'vitest'
import { ORCAD_MACHINE_NAME_PROBE, parseLoftdMachineNameProbe } from './loftd-machine-name-home'

function probe(env: Record<string, string>): string | null {
  const out = spawnSync('sh', ['-c', ORCAD_MACHINE_NAME_PROBE], {
    env: { PATH: process.env.PATH ?? '/usr/bin:/bin', ...env },
    encoding: 'utf8'
  }).stdout
  return parseLoftdMachineNameProbe(out.split('\n')).machineName
}

// 1.7.1 told users to set ORCA_MACHINE_NAME; a different name picks a different data home.
describe.skipIf(process.platform === 'win32')('the host machine name', () => {
  it('reads the 1.7.x variable', () => {
    expect(probe({ ORCA_MACHINE_NAME: 'box-a' })).toBe('box-a')
  })

  it('prefers the new variable and reads none when unset', () => {
    expect(probe({ AGENT_LOFT_MACHINE_NAME: 'new', ORCA_MACHINE_NAME: 'old' })).toBe('new')
    expect(probe({})).toBeNull()
  })
})
