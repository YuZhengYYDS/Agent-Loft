import { expect, it } from 'vitest'
import { hostsRuntimeChildren } from './wsl-loftd-runtime-children'

it('knows a WSL-deployed orcad by its launch marker and the distro, never one alone', () => {
  const wsl = { AGENT_LOFT_WSL_LOFTD_HOST: '1', WSL_DISTRO_NAME: 'Ubuntu' }
  expect(hostsRuntimeChildren(wsl, 'linux')).toBe(true)
  expect(
    hostsRuntimeChildren({ AGENT_LOFT_WSL_LOFTD_HOST: '1', WSL_INTEROP: '/run/x' }, 'linux')
  ).toBe(true)
  expect(hostsRuntimeChildren({ AGENT_LOFT_WSL_LOFTD_HOST: '1' }, 'linux')).toBe(false)
  expect(hostsRuntimeChildren({ WSL_DISTRO_NAME: 'Ubuntu' }, 'linux')).toBe(false)
  expect(hostsRuntimeChildren(wsl, 'darwin')).toBe(false)
})
