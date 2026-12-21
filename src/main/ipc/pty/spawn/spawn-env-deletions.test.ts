import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { AgentHookServer } from '../../../agent-hooks/server/agent-hook-server'
import { LEGACY_PANE_ENV_NAMES } from '../../../../shared/legacy/orca-persisted-names'
import { assemblePtySpawnEnvDeletions } from './spawn-env-deletions'

const HOOK_ENV_NAMES = [
  'AGENT_LOFT_AGENT_HOOK_ENDPOINT',
  'AGENT_LOFT_AGENT_HOOK_ENV',
  'AGENT_LOFT_AGENT_HOOK_OPENCODE_TUI',
  'AGENT_LOFT_AGENT_HOOK_PORT',
  'AGENT_LOFT_AGENT_HOOK_TOKEN',
  'AGENT_LOFT_AGENT_HOOK_TRANSPORT',
  'AGENT_LOFT_AGENT_HOOK_VERSION'
]

let root: string
let server: AgentHookServer

beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), 'spawn-env-deletions-'))
  server = new AgentHookServer()
  await server.start({ env: 'production', userDataPath: join(root, 'profile') })
})

afterEach(() => {
  server.stop()
  rmSync(root, { recursive: true, force: true })
})

// A 1.7.x daemon renames the token to its old spelling, then honours deletions: deleting that spelling drops it.
it('keeps every hook name in a daemon pane and asks no provider to delete either spelling', () => {
  const hookEnv = server.buildPtyEnv()
  expect(Object.keys(hookEnv).sort()).toEqual(HOOK_ENV_NAMES)

  const { env, envToDelete } = assemblePtySpawnEnvDeletions({
    env: { PATH: '/usr/bin:/bin', ...hookEnv },
    callerEnvToDelete: undefined,
    agentTeamsEnvToDelete: [],
    isDaemonHostSpawn: true,
    connectionId: null,
    skipCodexHomeEnv: false,
    stripInheritedLoftCodexHome: false,
    codexResumeHomeSelected: false,
    settings: undefined
  })

  for (const name of HOOK_ENV_NAMES) {
    expect(env?.[name]).toBe(hookEnv[name])
    expect(envToDelete).not.toContain(name)
    expect(envToDelete).not.toContain(LEGACY_PANE_ENV_NAMES[name])
  }
})
