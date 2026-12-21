import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { LEGACY_PANE_ENV_NAMES } from './legacy/orca-persisted-names'
import { withAgentLoftEnvPreamble } from './loft-env-preamble'

const OLD = LEGACY_PANE_ENV_NAMES.AGENT_LOFT_PANE_KEY
// Prints what a 1.8.0 script body sees, and whether a child the script starts sees it too.
const SCRIPT =
  '#!/bin/sh\nprintf \'%s|%s\' "${AGENT_LOFT_PANE_KEY-unset}" "$(env | grep -c \'^AGENT_LOFT_PANE_KEY=\')"\n'

let dir: string | null = null
afterEach(() => {
  if (dir) {
    rmSync(dir, { recursive: true, force: true })
  }
  dir = null
})

function run(env: Record<string, string>): string {
  dir = mkdtempSync(join(tmpdir(), 'agent-loft-preamble-'))
  const path = join(dir, 'hook.sh')
  writeFileSync(path, withAgentLoftEnvPreamble(SCRIPT))
  return execFileSync('/bin/sh', [path], { env: { PATH: '/usr/bin:/bin', ...env } }).toString()
}

describe.skipIf(process.platform === 'win32')('withAgentLoftEnvPreamble', () => {
  it('reads a 1.7.0 pane’s name, for the script and its children', () => {
    expect(run({ [OLD]: 'old' })).toBe('old|1')
  })

  it('prefers the new name when both are set', () => {
    expect(run({ AGENT_LOFT_PANE_KEY: 'new', [OLD]: 'old' })).toBe('new|1')
  })

  it('leaves Windows scripts and already-converted scripts alone', () => {
    const cmd = '@echo off\r\nif "%AGENT_LOFT_PANE_KEY%"=="" exit /b 0\r\n'
    expect(withAgentLoftEnvPreamble(cmd)).toBe(cmd)
    const once = withAgentLoftEnvPreamble(SCRIPT)
    expect(withAgentLoftEnvPreamble(once)).toBe(once)
  })
})
