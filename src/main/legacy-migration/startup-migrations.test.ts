import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import type * as Os from 'node:os'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import { LEGACY_DOT_DIR } from '../../shared/legacy/orca-persisted-names'
import { LOFT_DOT_DIR, LOFT_HOME_NAMES } from '../../shared/loft-persisted-names'

const home = mkdtempSync(join(tmpdir(), 'loft-startup-home-'))

vi.mock('node:os', async (importOriginal) => ({
  ...(await importOriginal<typeof Os>()),
  homedir: () => home
}))

const { runStartupMigrations } = await import('./startup-migrations')

afterEach(() => {
  rmSync(home, { recursive: true, force: true })
})

it('changes nothing outside a 1.7.x root a server is verified on before the move', () => {
  const legacyRoot = join(home, LEGACY_DOT_DIR)
  mkdirSync(legacyRoot, { recursive: true })
  writeFileSync(join(legacyRoot, LOFT_HOME_NAMES.claudeThemeSync), '{}')

  const result = runStartupMigrations({ userDataPath: legacyRoot, caller: 'loftd' })

  expect(result.home).toBeNull()
  expect(existsSync(join(legacyRoot, LOFT_HOME_NAMES.claudeThemeSync))).toBe(true)
  expect(existsSync(join(home, LOFT_DOT_DIR))).toBe(false)
})
