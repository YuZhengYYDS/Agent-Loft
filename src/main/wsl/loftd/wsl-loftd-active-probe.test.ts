import { spawnSync } from 'node:child_process'
import { describe, expect, it } from 'vitest'
import { WSL_HOST_MARKER_GREP } from './wsl-loftd-active-probe'

function isWslHost(environ: string): boolean {
  return spawnSync('sh', ['-c', WSL_HOST_MARKER_GREP], { input: environ }).status === 0
}

describe.skipIf(process.platform === 'win32')('the WSL host launch marker', () => {
  it.each(['AGENT_LOFT_WSL_LOFTD_HOST=1', 'ORCA_WSL_ORCAD_HOST=1'])('recognises %s', (marker) => {
    expect(isWslHost(`HOME=/root\n${marker}\nPATH=/bin\n`)).toBe(true)
  })

  it('rejects other values and lookalikes', () => {
    expect(isWslHost('ORCA_WSL_ORCAD_HOST=0\nX_ORCA_WSL_ORCAD_HOST=1\n')).toBe(false)
  })
})
