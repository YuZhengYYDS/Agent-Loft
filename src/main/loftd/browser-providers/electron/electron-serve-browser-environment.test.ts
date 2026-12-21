import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ app: {}, BaseWindow: class {} }))

import { isLoftdSidecarLaunch } from '../../../window/activation/foreground-activation-policy'
import { electronServeEnvironment } from './electron-serve-browser-environment'

describe('the browser helper flag across versions', () => {
  it('is written under every name an installed 1.7.x app reads', () => {
    const env = electronServeEnvironment('/tmp/profile')
    expect(env).toMatchObject({
      AGENT_LOFT_LOFTD_SIDECAR: '1',
      AGENT_LOFT_ORCAD_SIDECAR: '1',
      ORCA_ORCAD_SIDECAR: '1'
    })
    expect(isLoftdSidecarLaunch(env)).toBe(true)
  })

  it.each(['AGENT_LOFT_ORCAD_SIDECAR', 'ORCA_ORCAD_SIDECAR'])('reads %s', (name) => {
    expect(isLoftdSidecarLaunch({ [name]: '1' })).toBe(true)
    expect(isLoftdSidecarLaunch({ [name]: '0' })).toBe(false)
  })
})
