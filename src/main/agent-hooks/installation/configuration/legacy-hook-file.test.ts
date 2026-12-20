import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  LEGACY_COPILOT_HOOK_FILE,
  LEGACY_DOT_DIR
} from '../../../../shared/legacy/orca-persisted-names'
import { LOFT_AGENT_CONFIG_NAMES } from '../../../../shared/loft-persisted-names'
import { createManagedCommandMatcher } from '../commands/managed-hook-command-matching'
import { retireLegacyHookFile } from './legacy-hook-file'

const roots: string[] = []
afterEach(() => {
  for (const root of roots.splice(0)) {
    rmSync(root, { recursive: true, force: true })
  }
})

const matcher = createManagedCommandMatcher('copilot-hook.sh')
const ours = { type: 'command', bash: `"$HOME/${LEGACY_DOT_DIR}/agent-hooks/copilot-hook.sh"` }
const mine = { type: 'command', bash: './my-hook.sh' }

function setup(legacy: unknown, current?: unknown): { legacy: string; current: string } {
  const dir = mkdtempSync(join(tmpdir(), 'loft-legacy-hook-file-'))
  roots.push(dir)
  const paths = {
    legacy: join(dir, LEGACY_COPILOT_HOOK_FILE),
    current: join(dir, LOFT_AGENT_CONFIG_NAMES.copilotHookFile)
  }
  writeFileSync(paths.legacy, JSON.stringify(legacy))
  if (current !== undefined) {
    writeFileSync(paths.current, JSON.stringify(current))
  }
  return paths
}

const readJson = (path: string): unknown => JSON.parse(readFileSync(path, 'utf8'))

describe('retireLegacyHookFile', () => {
  it('moves the old file whole while the new name is free', () => {
    const paths = setup({ version: 1, hooks: { sessionStart: [ours, mine] } })
    expect(retireLegacyHookFile(paths.legacy, paths.current, matcher)).toBe('moved')
    expect(existsSync(paths.legacy)).toBe(false)
    expect(readJson(paths.current)).toEqual({ version: 1, hooks: { sessionStart: [ours, mine] } })
    expect(retireLegacyHookFile(paths.legacy, paths.current, matcher)).toBe('absent')
  })

  it('takes only our entries out of a file 1.7.x rewrote; user entries stay', () => {
    const current = { version: 1, hooks: { sessionStart: [mine] } }
    const paths = setup(
      { version: 1, hooks: { sessionStart: [ours, mine], stop: [ours] } },
      current
    )
    expect(retireLegacyHookFile(paths.legacy, paths.current, matcher)).toBe('cleaned')
    expect(readJson(paths.legacy)).toEqual({ version: 1, hooks: { sessionStart: [mine] } })
    expect(readJson(paths.current)).toEqual(current)
    expect(retireLegacyHookFile(paths.legacy, paths.current, matcher)).toBe('kept')
  })

  it('deletes an old file that held only our entries', () => {
    const paths = setup({ version: 1, hooks: { stop: [ours] } }, { version: 1, hooks: {} })
    expect(retireLegacyHookFile(paths.legacy, paths.current, matcher)).toBe('cleaned')
    expect(existsSync(paths.legacy)).toBe(false)
  })
})
