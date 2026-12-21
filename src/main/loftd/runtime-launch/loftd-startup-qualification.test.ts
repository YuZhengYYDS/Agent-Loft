import { readFile, rm, stat, symlink, utimes, writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { LOFTD_MANAGED_ACTIVATION_ROOT_ENV } from '../../../shared/remote-runtime/serve-supervisor/loftd-managed-launch-env'
import {
  consumeLoftdStartupQualification,
  isQualifiableLoftdSlot,
  loftdStartupQualificationKey,
  loftdStartupQualificationUnchangedBy,
  recordLoftdStartupQualification
} from './loftd-startup-qualification'
import { createQualifiableLoftdSlot } from './testing/qualifiable-loftd-slot-fixture'

const cleanups: (() => Promise<void>)[] = []
afterEach(async () => {
  await Promise.all(cleanups.splice(0).map((cleanup) => cleanup()))
})

/** Same length and same mtime: only the inode change time tells the files apart. */
async function rewriteInPlace(path: string): Promise<void> {
  const before = await stat(path)
  const text = await readFile(path, 'utf8')
  await writeFile(path, text.replace(/^\/\//, '/*').replace(/\n$/, '*'))
  await utimes(path, before.atime, before.mtime)
}

describe('startup qualification of a standalone slot', () => {
  it('admits only a slot directly under the serving profile, or a managed one', async () => {
    const { userDataPath, slotDir } = await createQualifiableLoftdSlot()
    const profile = { AGENT_LOFT_USER_DATA: userDataPath }

    expect(await isQualifiableLoftdSlot(slotDir, profile, undefined)).toBe(true)
    expect(
      await isQualifiableLoftdSlot(
        slotDir,
        { AGENT_LOFT_USER_DATA: join(userDataPath, 'other') },
        undefined
      )
    ).toBe(false)
    expect(
      await isQualifiableLoftdSlot(
        join(userDataPath, '.agent-loft-remote', 'runtimes'),
        profile,
        undefined
      )
    ).toBe(false)
    expect(await isQualifiableLoftdSlot('/opt/orca-server/orcad', profile, undefined)).toBe(false)

    // A data root configured through a link owns the same slots, whichever spelling the slot has.
    const alias = `${userDataPath}-alias`
    await symlink(userDataPath, alias)
    cleanups.push(() => rm(alias, { force: true }))
    const aliased = { AGENT_LOFT_USER_DATA: alias }
    expect(await isQualifiableLoftdSlot(slotDir, aliased, undefined)).toBe(true)
    expect(
      await isQualifiableLoftdSlot(
        join(alias, '.agent-loft-remote', basename(slotDir)),
        profile,
        undefined
      )
    ).toBe(true)
    expect(await isQualifiableLoftdSlot('/opt/orca-server/orcad', aliased, undefined)).toBe(false)
    expect(
      await isQualifiableLoftdSlot(
        '/opt/orca-server/orcad',
        { [LOFTD_MANAGED_ACTIVATION_ROOT_ENV]: '/x' },
        undefined
      )
    ).toBe(true)
  })

  it('vouches once for a slot the full check left untouched', async () => {
    const { slotDir, version } = await createQualifiableLoftdSlot()

    const { key } = await loftdStartupQualificationUnchangedBy(
      slotDir,
      version,
      async () => 'checked'
    )
    expect(key).not.toBeNull()
    await recordLoftdStartupQualification(slotDir, key!)

    const atLaunch = await loftdStartupQualificationKey(slotDir, version)
    expect(await consumeLoftdStartupQualification(slotDir, atLaunch)).toBe(true)
    expect(await consumeLoftdStartupQualification(slotDir, atLaunch)).toBe(false)
  })

  it('does not vouch when a file changed while the full check ran', async () => {
    const { slotDir, version, artifacts } = await createQualifiableLoftdSlot()

    const { key } = await loftdStartupQualificationUnchangedBy(slotDir, version, () =>
      rewriteInPlace(join(slotDir, artifacts[0]))
    )

    expect(key).toBeNull()
  })

  it.each(['artifact', 'runtime', 'environment'] as const)(
    'requires the full check again after the %s changes',
    async (changed) => {
      const { slotDir, version, artifacts, userDataPath } = await createQualifiableLoftdSlot()
      const runtime = join(userDataPath, 'node')
      await writeFile(runtime, '// runtime 1\n')
      const env = { TMPDIR: '/tmp/one' }
      await recordLoftdStartupQualification(
        slotDir,
        await loftdStartupQualificationKey(slotDir, version, env, runtime)
      )

      if (changed === 'artifact') {
        await rewriteInPlace(join(slotDir, artifacts.at(-1)!))
      } else if (changed === 'runtime') {
        await rewriteInPlace(runtime)
      }
      const atLaunch = await loftdStartupQualificationKey(
        slotDir,
        version,
        changed === 'environment' ? { TMPDIR: '/tmp/two' } : env,
        runtime
      )

      expect(await consumeLoftdStartupQualification(slotDir, atLaunch)).toBe(false)
    }
  )

  it.each([
    [
      'AGENT_LOFT_USE_RUST_PTY_HOST',
      { AGENT_LOFT_USE_RUST_PTY_HOST: '1' },
      { AGENT_LOFT_USE_RUST_PTY_HOST: '0' }
    ],
    [
      'AGENT_LOFT_TERMINAL_HOST_BIN',
      { AGENT_LOFT_TERMINAL_HOST_BIN: '/a/orca-terminal-host' },
      { AGENT_LOFT_TERMINAL_HOST_BIN: '/b/orca-terminal-host' }
    ]
  ] as const)(
    'invalidates qualification when %s changes',
    async (_name, initialEnv, changedEnv) => {
      const { slotDir, version, userDataPath } = await createQualifiableLoftdSlot()
      const runtime = join(userDataPath, 'node')
      await writeFile(runtime, '// runtime 1\n')
      await recordLoftdStartupQualification(
        slotDir,
        await loftdStartupQualificationKey(slotDir, version, initialEnv, runtime)
      )

      const atLaunch = await loftdStartupQualificationKey(slotDir, version, changedEnv, runtime)
      expect(await consumeLoftdStartupQualification(slotDir, atLaunch)).toBe(false)
    }
  )
})
