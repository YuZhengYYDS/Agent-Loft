import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  LOFT_DOT_DIR,
  LOFT_MANAGED_HOOK_INSTALL_LOCK
} from '../../../../shared/loft-persisted-names'
import { withManagedHookInstallLock } from './managed-hook-install-lock'
import { tryCreateManagedHookLock } from './managed-hook-lock-records'
import { readDurableHostToken, readManagedHookProcessIdentity } from './managed-hook-owner-identity'

const uid = process.getuid?.() ?? 0
const OLD = '3f1d3c0e-0000-4000-8000-0000000000aa'
const NEW = '3f1d3c0e-0000-4000-8000-0000000000bb'
const dirs: string[] = []

afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

async function hostWithTwoTokens(): Promise<{ home: string; lockParent: string }> {
  const root = await mkdtemp(join(tmpdir(), 'hook-two-tokens-'))
  dirs.push(root)
  for (const [name, token] of [
    [`orca-managed-hooks-${uid}`, OLD],
    [`agent-loft-managed-hooks-${uid}`, NEW]
  ] as const) {
    await mkdir(join(root, 'tmp', name), { recursive: true, mode: 0o700 })
    await writeFile(join(root, 'tmp', name, 'host-id'), token, { mode: 0o600 })
  }
  expect(await readDurableHostToken(join(root, 'tmp'))).toBe(NEW)
  const home = join(root, 'home')
  const lockParent = join(home, LOFT_DOT_DIR)
  await mkdir(lockParent, { recursive: true })
  return { home, lockParent }
}

describe.skipIf(process.platform === 'win32')('a host named by two tokens', () => {
  it('waits for a lock held under the other token instead of calling it another host', async () => {
    const { home, lockParent } = await hostWithTwoTokens()
    const mine = (await readManagedHookProcessIdentity(process.pid)) as string
    await tryCreateManagedHookLock(
      lockParent,
      join(lockParent, LOFT_MANAGED_HOOK_INSTALL_LOCK),
      `host-token:${OLD}`,
      mine
    )
    const attempt = withManagedHookInstallLock(
      home,
      undefined,
      async () => 'ran',
      `host-token:${NEW}`,
      {
        waitTimeoutMs: 150
      }
    )
    await expect(attempt).rejects.toThrow(/Timed out waiting/)
  })

  it('reclaims a lock a crashed holder left under the other token', async () => {
    const { home, lockParent } = await hostWithTwoTokens()
    await tryCreateManagedHookLock(
      lockParent,
      join(lockParent, LOFT_MANAGED_HOOK_INSTALL_LOCK),
      `host-token:${OLD}`,
      'no-such-process-identity'
    )
    await expect(
      withManagedHookInstallLock(home, undefined, async () => 'ran', `host-token:${NEW}`)
    ).resolves.toBe('ran')
  })
})
