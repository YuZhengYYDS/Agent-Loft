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

const BASE_INPUT = {
  callerEnvToDelete: undefined,
  agentTeamsEnvToDelete: [],
  isDaemonHostSpawn: true,
  connectionId: null,
  skipCodexHomeEnv: false,
  stripInheritedLoftCodexHome: false,
  codexResumeHomeSelected: false,
  settings: undefined
}

// The 1.7.1 daemon (spawn-environment.ts deleteRequestedDaemonEnvKeys), which tests only the old names.
function daemon171Unsets(keys: string[], daemonEnv: Record<string, string>): string[] {
  const unset: string[] = []
  const codexHome = daemonEnv.AGENT_LOFT_CODEX_HOME ?? daemonEnv.ORCA_CODEX_HOME
  if (
    keys.includes('ORCA_CODEX_HOME') &&
    codexHome !== undefined &&
    daemonEnv.CODEX_HOME === codexHome
  ) {
    unset.push('CODEX_HOME')
  }
  if (keys.includes('ORCA_OPENCODE_CONFIG_DIR')) {
    unset.push('OPENCODE_CONFIG_DIR')
  }
  return unset
}

it('lets a surviving 1.7.x daemon drop its inherited overlay Codex home and OpenCode dir', () => {
  const { envToDelete } = assemblePtySpawnEnvDeletions({
    ...BASE_INPUT,
    env: { PATH: '/usr/bin' },
    callerEnvToDelete: ['AGENT_LOFT_OPENCODE_CONFIG_DIR', 'AGENT_LOFT_OPENCODE_SOURCE_CONFIG_DIR'],
    stripInheritedLoftCodexHome: true
  })
  expect(envToDelete).toEqual(
    expect.arrayContaining([
      'AGENT_LOFT_CODEX_HOME',
      'ORCA_CODEX_HOME',
      'AGENT_LOFT_OPENCODE_CONFIG_DIR',
      'ORCA_OPENCODE_CONFIG_DIR',
      'ORCA_OPENCODE_SOURCE_CONFIG_DIR',
      'AGENT_LOFT_CODEX_ISOLATE',
      'ORCA_CODEX_ISOLATE'
    ])
  )
  expect(
    daemon171Unsets(envToDelete, { ORCA_CODEX_HOME: '/overlay', CODEX_HOME: '/overlay' })
  ).toEqual(['CODEX_HOME', 'OPENCODE_CONFIG_DIR'])
})

it('keeps the resume home out of every Codex home deletion spelling', () => {
  const { envToDelete } = assemblePtySpawnEnvDeletions({
    ...BASE_INPUT,
    env: { PATH: '/usr/bin' },
    stripInheritedLoftCodexHome: true,
    skipCodexHomeEnv: true,
    codexResumeHomeSelected: true
  })
  expect(envToDelete).not.toContain('ORCA_CODEX_HOME')
  expect(envToDelete).not.toContain('AGENT_LOFT_CODEX_HOME')
  expect(envToDelete).not.toContain('CODEX_HOME')
})

it('also lists the old spelling of every per-agent config name', () => {
  const { envToDelete } = assemblePtySpawnEnvDeletions({
    ...BASE_INPUT,
    env: { PATH: '/usr/bin' }
  })
  expect(envToDelete).toEqual(
    expect.arrayContaining([
      'ORCA_MIMOCODE_CONFIG_DIR',
      'ORCA_MIMOCODE_SOURCE_CONFIG_DIR',
      'ORCA_OPENCODE_AGENT',
      'ORCA_CLAUDE_AGENT_VIEW_PLUGIN_DIR'
    ])
  )
})
