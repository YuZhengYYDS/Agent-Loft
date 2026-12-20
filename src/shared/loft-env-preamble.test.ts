import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { withAgentLoftEnvPreamble } from './loft-env-preamble'

// Prints what the 1.7.0-era script body sees, and whether ORCA_PANE_KEY leaked into a child's env.
const SCRIPT =
  '#!/bin/sh\nprintf \'%s|%s\' "${ORCA_PANE_KEY-unset}" "$(env | grep -c \'^ORCA_PANE_KEY=\')"\n'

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
  it('fills the old name from a new-only terminal without exporting it', () => {
    expect(run({ AGENT_LOFT_PANE_KEY: 'new' })).toBe('new|0')
  })

  it('keeps a 1.7.0 terminal’s old name', () => {
    expect(run({ ORCA_PANE_KEY: 'old' })).toBe('old|1')
  })

  it('prefers the new name when both are set', () => {
    expect(run({ AGENT_LOFT_PANE_KEY: 'new', ORCA_PANE_KEY: 'old' })).toBe('new|1')
  })

  it('leaves Windows scripts and already-converted scripts alone', () => {
    const cmd = '@echo off\r\nif "%ORCA_PANE_KEY%"=="" exit /b 0\r\n'
    expect(withAgentLoftEnvPreamble(cmd)).toBe(cmd)
    const once = withAgentLoftEnvPreamble(SCRIPT)
    expect(withAgentLoftEnvPreamble(once)).toBe(once)
  })
})
