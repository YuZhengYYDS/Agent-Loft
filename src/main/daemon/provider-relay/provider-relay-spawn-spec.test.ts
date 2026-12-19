import { expect, it } from 'vitest'
import type { ProviderRelaySpawnSpec } from '../protocol/daemon-provider-relay-protocol'
import { validProviderRelaySpawnSpec } from './provider-relay-spawn-spec'

it('admits only the provider owner, under its macOS name or the name Linux and 1.7.0 use', () => {
  const spec = (ownerExecutable: string) =>
    ({
      command: '/bin/echo',
      args: [],
      cwd: '/tmp',
      ownerExecutable,
      env: {}
    }) as unknown as ProviderRelaySpawnSpec
  const admitted = (path: string) => validProviderRelaySpawnSpec(spec(path))
  expect(admitted('/A/Agent Loft.app/Contents/MacOS/agent-loft-provider-exec')).toBe(true)
  expect(admitted('/opt/agent-loft/resources/bin/orca-provider-exec')).toBe(true)
  expect(admitted('/bin/sh')).toBe(false)
  expect(admitted('/tmp/agent-loft-provider-exec-x')).toBe(false)
  expect(admitted('agent-loft-provider-exec')).toBe(false)
})
