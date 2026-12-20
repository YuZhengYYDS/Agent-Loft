// @orca-isolated-worker -- vi.mock stands in for the deploy's distro hold, recovery and install steps.
// #49559: the launch connect never installs a server, never keeps a distro held for one, and its
// refusal is quiet so the host stays neutral.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { OrcadHostTransport } from '../../managed-server/install/loftd-host-transport'
import type { WslDistroHolder } from '../discovery/wsl-distro-holder-types'
import { isQuietConnectFailure, WslOrcadNotInstalledError } from './wsl-loftd-connection-errors'
import { wslConnectDeploySpawns } from './wsl-loftd-connect-stop-fence'
import { deployAndLaunchWslOrcad } from './wsl-loftd-deploy'

type Steps = {
  held: 'spawned' | 'adopted'
  active: string | null
  materialize: ReturnType<typeof vi.fn>
}
const steps = vi.hoisted((): Steps => ({
  held: 'spawned',
  active: null,
  materialize: vi.fn(async () => '/tmp/orcad')
}))
vi.mock('./wsl-loftd-held-context', () => ({
  holdWslDistroWithContext: async () => ({
    context: { activationRecord: { active: steps.active }, serverTarget: {} },
    connectState: null,
    launchIdentity: { holder: steps.held, linuxUser: null, defaultLinuxUser: null }
  })
}))
vi.mock('../../managed-server/lifecycle/loftd-managed-runtime-context', async (original) => ({
  ...(await original<object>()),
  managedOrcadSlot: () => ({})
}))
vi.mock('./wsl-loftd-connect-state-snapshot', () => ({
  wslOrcadConnectStateHints: () => ({ instanceLock: () => undefined })
}))
vi.mock('../../managed-server/activation/loftd-activation-recovery', () => ({
  recoverInterruptedOrcadActivation: async () => ({ outcome: 'none' })
}))
vi.mock('./wsl-loftd-instance-adoption', () => ({
  adoptUnrecordedWslOrcad: async () => ({ outcome: 'none' })
}))
vi.mock('../../loftd/artifact-slots/loftd-artifact-materializer', () => ({
  materializeOrcadArtifact: steps.materialize
}))

// oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the mocked steps never use it
const transport = {} as OrcadHostTransport

function holder(): { holder: WslDistroHolder; release: ReturnType<typeof vi.fn> } {
  const release = vi.fn(async () => ({ state: 'none' }))
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the refusal only releases
  return { holder: { release } as unknown as WslDistroHolder, release }
}

const deploy = (fake: WslDistroHolder) =>
  deployAndLaunchWslOrcad('Ubuntu', {
    holder: fake,
    requireInstalled: true,
    createTransport: () => transport,
    readRegistryId: async () => null
  })

beforeEach(() => {
  steps.held = 'spawned'
  steps.active = null
  steps.materialize.mockClear()
})

describe('launch connect install refusal', () => {
  it('refuses before materializing anything and lets go of the holder it spawned', async () => {
    const fake = holder()
    await expect(deploy(fake.holder)).rejects.toBeInstanceOf(WslOrcadNotInstalledError)
    expect(steps.materialize).not.toHaveBeenCalled()
    expect(fake.release).toHaveBeenCalledWith('Ubuntu')
  })

  it('keeps a holder it only adopted: that one predates this connect', async () => {
    steps.held = 'adopted'
    const fake = holder()
    await expect(deploy(fake.holder)).rejects.toBeInstanceOf(WslOrcadNotInstalledError)
    expect(fake.release).not.toHaveBeenCalled()
  })

  it('is quiet, and rides with a no-boot connect into its deploy options', () => {
    expect(isQuietConnectFailure(new WslOrcadNotInstalledError('Ubuntu'))).toBe(true)
    const spawns = wslConnectDeploySpawns(
      'Ubuntu',
      transport,
      {},
      { requireRunning: async () => true, requireInstalled: true }
    )
    expect(spawns.options.requireInstalled).toBe(true)
    spawns.dispose()
    expect(wslConnectDeploySpawns('Ubuntu', transport, {}, {}).options.requireInstalled).toBe(
      undefined
    )
  })
})

describe('Add progress stages', () => {
  it('never says the distro is starting: an Add reports a real boot before the deploy runs', async () => {
    const onStage = vi.fn()
    await expect(
      deployAndLaunchWslOrcad('Ubuntu', {
        holder: holder().holder,
        requireInstalled: true,
        createTransport: () => transport,
        readRegistryId: async () => null,
        onStage
      })
    ).rejects.toBeInstanceOf(WslOrcadNotInstalledError)
    expect(onStage).not.toHaveBeenCalledWith('starting-distro')
  })
})
