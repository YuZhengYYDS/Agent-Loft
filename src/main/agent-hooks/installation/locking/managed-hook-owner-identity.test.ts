import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { readDurableHostToken } from './managed-hook-owner-identity'

const uid = process.getuid?.() ?? 0
const readIfAny = (path: string): Promise<string | null> =>
  readFile(path, 'utf8').then(
    (text) => text.trim(),
    () => null
  )

describe.skipIf(process.platform === 'win32')(
  'managed-hook host token across 1.7.x and 1.8.0',
  () => {
    let root: string
    beforeEach(async () => {
      root = await mkdtemp(join(tmpdir(), 'hook-host-token-'))
    })
    afterEach(() => rm(root, { recursive: true, force: true }))

    it('publishes the token a 1.7.x process on the same host reads', async () => {
      const token = await readDurableHostToken(root)
      expect(token).toBeTruthy()
      expect(await readIfAny(join(root, `orca-managed-hooks-${uid}`, 'host-id'))).toBe(token)
      expect(await readIfAny(join(root, `agent-loft-managed-hooks-${uid}`, 'host-id'))).toBe(token)
    })

    it('adopts the token a 1.7.x process wrote first', async () => {
      const { mkdir, writeFile } = await import('node:fs/promises')
      const dir = join(root, `orca-managed-hooks-${uid}`)
      await mkdir(dir, { mode: 0o700 })
      await writeFile(join(dir, 'host-id'), '3f1d3c0e-0000-4000-8000-000000000001', { mode: 0o600 })
      expect(await readDurableHostToken(root)).toBe('3f1d3c0e-0000-4000-8000-000000000001')
    })

    it('never rewrites a published token when the two folders differ', async () => {
      const { mkdir, writeFile } = await import('node:fs/promises')
      const oldToken = '3f1d3c0e-0000-4000-8000-000000000002'
      const newToken = '3f1d3c0e-0000-4000-8000-000000000003'
      for (const [name, token] of [
        [`orca-managed-hooks-${uid}`, oldToken],
        [`agent-loft-managed-hooks-${uid}`, newToken]
      ] as const) {
        await mkdir(join(root, name), { mode: 0o700 })
        await writeFile(join(root, name, 'host-id'), token, { mode: 0o600 })
      }
      expect(await readDurableHostToken(root)).toBe(newToken)
      expect(await readIfAny(join(root, `orca-managed-hooks-${uid}`, 'host-id'))).toBe(oldToken)
      expect(await readIfAny(join(root, `agent-loft-managed-hooks-${uid}`, 'host-id'))).toBe(
        newToken
      )
    })
  }
)
