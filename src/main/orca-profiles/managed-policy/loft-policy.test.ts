import { it, expect, vi } from 'vitest'
import { loadManagedPolicy } from './managed-policy-reader'
import { BUNDLE_ID } from '../../../shared/loft-build'

const files = vi.hoisted(() => new Map<string, number>())
vi.mock('node:fs/promises', async (importOriginal) => ({
  ...(await importOriginal<typeof import('node:fs/promises')>()),
  lstat: async (path: string) => {
    if (!files.has(path)) throw Object.assign(new Error('absent'), { code: 'ENOENT' })
    return { isFile: () => true, isSymbolicLink: () => false, uid: 0, mode: files.get(path) }
  }
}))
vi.mock('node:os', async (importOriginal) => ({
  ...(await importOriginal<typeof import('node:os')>()),
  userInfo: () => ({ username: 'fixture' })
}))
vi.mock('@agent-loft/process-host', () => ({
  runProcess: async ({ args }: { args: string[] }) => ({
    code: 0,
    stdout: JSON.stringify({
      requireSignIn: true,
      allowedOrgIds: [args.at(-1)?.includes(BUNDLE_ID) ? 'org_new' : 'org_old']
    })
  })
}))

it('prefers current user policy over old machine policy and only falls back on absence', async () => {
  const read = () => loadManagedPolicy({ platform: 'darwin', env: {}, packaged: true })
  const current = '/Library/Managed Preferences/fixture/' + BUNDLE_ID + '.plist'
  files.set('/Library/Managed Preferences/com.stablyai.orca.plist', 0o644)
  expect(await read()).toMatchObject({ policy: { allowedOrgIds: ['org_old'] } })
  files.set(current, 0o644)
  expect(await read()).toMatchObject({ policy: { allowedOrgIds: ['org_new'] } })
  files.set(current, 0o666)
  expect(await read()).toMatchObject({ status: 'invalid' })
})
