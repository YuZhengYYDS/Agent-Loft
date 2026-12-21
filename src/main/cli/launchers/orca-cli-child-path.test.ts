import { afterEach, describe, expect, it } from 'vitest'
import { setAppEnvironment } from '../../../shared/app-lifecycle/app-environment'
import { prependLoftCliDirToChildPath } from './orca-cli-child-path'

const slot = Symbol.for('orca.host.appEnvironment')
afterEach(() => {
  ;(globalThis as Record<symbol, unknown>)[slot] = null
})

describe('prependLoftCliDirToChildPath', () => {
  it('leaves the 1.7.x forwarder folders out of the new pane PATH', () => {
    const launcher = '/home/u/.agent-loft/cli/launcher/agent-loft'
    setAppEnvironment({
      getCliLauncherPath: () => launcher,
      getPath: () => '/x',
      getAppPath: () => '/x',
      getVersion: () => '1',
      isPackaged: () => true,
      onWillQuit: () => {},
      exit: () => {},
      getAppMetrics: () => []
    })
    const env: Record<string, string> = {
      PATH: '/home/u/.orca/cli/bin:/home/u/.agent-loft/cli/bin:/home/u/.orca-0a1b2c3d/cli/bin:/usr/bin'
    }
    prependLoftCliDirToChildPath(env, {
      isPackaged: true,
      userDataPath: '/home/u/.agent-loft',
      platform: 'linux'
    })
    expect(env.PATH).toBe('/home/u/.agent-loft/cli/launcher:/usr/bin')
  })
})
