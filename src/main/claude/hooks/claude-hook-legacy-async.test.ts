import { spawnSync } from 'node:child_process'
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { LEGACY_HOOK_ASYNC_ENV } from '../../../shared/legacy/orca-persisted-names'
import { getManagedScript } from './hook-script'

const ANSWER =
  '{"hookSpecificOutput":{"hookEventName":"PermissionRequest","decision":{"behavior":"allow"}}}'
const PAYLOAD = '{"hook_event_name":"PermissionRequest","tool_name":"Bash","tool_input":{}}'
const roots: string[] = []

afterEach(() => {
  for (const root of roots.splice(0)) {
    rmSync(root, { recursive: true, force: true })
  }
})

// An entry 1.7.1 wrote still exports its old flag until the first install replaces it.
function runPermissionRequest(extraEnv: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), 'loft-claude-async-'))
  roots.push(dir)
  mkdirSync(join(dir, 'bin'))
  const curl = join(dir, 'bin', 'curl')
  writeFileSync(curl, `#!/bin/sh\ncat >/dev/null\nprintf '%s' '${ANSWER}'\n`)
  chmodSync(curl, 0o755)
  const script = join(dir, 'claude-hook.sh')
  writeFileSync(script, getManagedScript('local', { decidesPreToolUse: true }))
  const result = spawnSync('/bin/sh', [script], {
    input: PAYLOAD,
    encoding: 'utf8',
    env: {
      PATH: `${join(dir, 'bin')}:/usr/bin:/bin`,
      HOME: dir,
      TMPDIR: dir,
      AGENT_LOFT_AGENT_HOOK_PORT: '1',
      AGENT_LOFT_AGENT_HOOK_TOKEN: 'token',
      AGENT_LOFT_PANE_KEY: 'pane',
      ...extraEnv
    }
  })
  return result.stdout.trim()
}

describe.skipIf(process.platform === 'win32')('Claude PermissionRequest script', () => {
  it('prints the answer when sync and only {} when the entry is async, old or new flag', () => {
    expect(runPermissionRequest({})).toBe(ANSWER)
    expect(runPermissionRequest({ AGENT_LOFT_HOOK_ASYNC: '1' })).toBe('{}')
    expect(runPermissionRequest({ [LEGACY_HOOK_ASYNC_ENV]: '1' })).toBe('{}')
  })
})
