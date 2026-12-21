import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  installBundledSkills,
  previewBundledSkillInstall
} from '../../main/skills/bundled-skill-install/bundled-skill-installation'
import { localBundledSkillInput } from '../../main/skills/bundled-skill-install/bundled-skill-local-host'
import type {
  BundledSkillInstallResult,
  BundledSkillOp,
  BundledSkillOpOutcome,
  BundledSkillPlan
} from '../../shared/skills/bundled/bundled-skill-plan'
import { resolveInvokedCliCommand } from '../orchestration/recovery/runtime-compatibility'
import { describeOutcomeOpLines } from './bundled-skill-install-lines'
import { dispatch } from '../dispatch/dispatch'
import { RuntimeClient } from '../runtime/client'
import { REPEATED_FLAG_SEPARATOR } from '../arguments/args'

vi.mock('../../main/skills/bundled-skill-install/bundled-skill-installation', () => ({
  installBundledSkills: vi.fn(),
  previewBundledSkillInstall: vi.fn()
}))
vi.mock('../../main/skills/bundled-skill-install/bundled-skill-local-host', () => ({
  localBundledSkillInput: vi.fn()
}))

const HOME = '/fixture-home'
const PROFILE = `${HOME}/orca-profile`
const NAME = 'agent-loft-computer-use'
const SHARED = `${HOME}/.agents/skills/${NAME}`
const CLAUDE = `${HOME}/.claude/skills/${NAME}`
const BACKUP = `${HOME}/.agents/.agent-loft-skill-backups/${NAME}-backup`
const FORMER = `${HOME}/.agents/skills/computer-use`
const RELEASED_FOLDER = {
  kind: 'folder',
  entries: ['SKILL.md:file'],
  skillDigest: '1'.repeat(64)
} as const
const EDITED_FOLDER = {
  ...RELEASED_FOLDER,
  entries: ['SKILL.md:file', 'agents:directory'],
  treeDigest: '4'.repeat(64)
} as const

const sharedWrite: BundledSkillOp = {
  kind: 'write',
  path: SHARED,
  role: 'shared',
  agents: [],
  observed: { kind: 'absent' },
  content: 'files',
  cleanup: []
}
const agentLink: BundledSkillOp = {
  kind: 'link',
  path: CLAUDE,
  role: 'agent',
  agents: ['claude'],
  observed: { kind: 'absent' },
  content: 'link',
  linkTarget: SHARED,
  requires: SHARED,
  cleanup: []
}

function planFor(...ops: BundledSkillOp[]): BundledSkillPlan {
  return {
    scope: 'global',
    homeDirectory: HOME,
    planDigest: '2'.repeat(64),
    skills: [{ name: NAME, digest: '3'.repeat(64), ops }]
  }
}

function resultFor(...ops: BundledSkillOpOutcome[]): BundledSkillInstallResult {
  return { scope: 'global', skills: [{ name: NAME, status: 'ran', ops }] }
}

let previousExitCode: typeof process.exitCode

beforeEach(() => {
  previousExitCode = process.exitCode
  // Managed shells can inherit this. The local CLI rejects forwarded invocations.
  vi.stubEnv('AGENT_LOFT_CLI_CWD', undefined)
  vi.stubEnv('AGENT_LOFT_USER_DATA_PATH', PROFILE)
  vi.mocked(localBundledSkillInput).mockReset()
  vi.mocked(previewBundledSkillInstall).mockReset()
  vi.mocked(installBundledSkills).mockReset()
})

afterEach(() => {
  process.exitCode = previousExitCode
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

async function run(
  verb: 'update' | 'install',
  plan: BundledSkillPlan,
  result: BundledSkillInstallResult,
  extraFlags: [string, string | boolean][] = []
): Promise<unknown> {
  vi.mocked(localBundledSkillInput).mockImplementation(async ({ selection }) => ({
    destination: { scope: 'global', homeDirectory: HOME },
    stateDirectory: `${PROFILE}/skill-installs`,
    agents: ['claude'],
    ...selection
  }))
  vi.mocked(previewBundledSkillInstall).mockResolvedValue(plan)
  vi.mocked(installBundledSkills).mockResolvedValue(result)
  const stdout = vi.spyOn(process.stdout, 'write').mockReturnValue(true)
  const flags = new Map<string, string | boolean>([
    ['skill', NAME],
    ['agent', 'claude'],
    ...extraFlags
  ])

  await dispatch(['skills', verb], {
    flags,
    client: new RuntimeClient(PROFILE, undefined, null, null, 'orca'),
    cwd: HOME,
    json: true
  })

  expect(stdout).toHaveBeenCalledTimes(1)
  return JSON.parse(String(stdout.mock.calls[0]?.[0]))
}

describe('bundled skill CLI partial publication', () => {
  it('counts an update that replaced one copy and refused a second', async () => {
    const plan = planFor(
      { ...sharedWrite, kind: 'replace', observed: EDITED_FOLDER },
      { ...agentLink, kind: 'replace', observed: EDITED_FOLDER }
    )
    const result = resultFor(
      { path: SHARED, kind: 'replace', status: 'done', backupPath: BACKUP, backupPaths: [BACKUP] },
      {
        path: CLAUDE,
        kind: 'replace',
        status: 'failed',
        error: 'EXDEV',
        backupRefusal: { path: CLAUDE, source: 'in-place' }
      }
    )
    const output = await run('update', plan, result, [['force', true]])

    expect(localBundledSkillInput).toHaveBeenCalledWith(
      expect.objectContaining({ selection: expect.objectContaining({ installedOnly: true }) })
    )
    expect(process.exitCode).toBe(1)
    expect(output).toMatchObject({
      result,
      summary: { changedCount: 1, ok: false, exitCode: 1, skills: [{ text: 'Needs attention' }] }
    })
  })

  it('counts an install that wrote a copy and could not finish a dependent link', async () => {
    const plan = planFor(
      { ...sharedWrite, previous: [{ path: FORMER, observed: RELEASED_FOLDER, forward: true }] },
      agentLink
    )
    const result = resultFor(
      { path: SHARED, kind: 'write', status: 'done', backupPath: BACKUP, backupPaths: [BACKUP] },
      { path: CLAUDE, kind: 'link', status: 'failed', error: 'EACCES' }
    )
    const output = await run('install', plan, result)

    expect(localBundledSkillInput).toHaveBeenCalledWith(
      expect.objectContaining({ selection: expect.objectContaining({ installedOnly: false }) })
    )
    expect(process.exitCode).toBe(1)
    expect(output).toMatchObject({
      result,
      summary: { changedCount: 1, ok: false, exitCode: 1, skills: [{ text: 'Needs attention' }] }
    })
  })
})

describe('bundled skill CLI blank skill entries', () => {
  it('rejects a blank --skill entry instead of installing only the rest', async () => {
    const flags = new Map<string, string | boolean>([
      ['skill', `${NAME}${REPEATED_FLAG_SEPARATOR}`],
      ['agent', 'claude']
    ])

    await expect(
      dispatch(['skills', 'install'], {
        flags,
        client: new RuntimeClient(PROFILE, undefined, null, null, 'orca'),
        cwd: HOME,
        json: true
      })
    ).rejects.toThrow('Missing value for --skill')
    expect(previewBundledSkillInstall).not.toHaveBeenCalled()
    expect(installBundledSkills).not.toHaveBeenCalled()
  })
})

describe('local skill installation messages', () => {
  async function output(verb: 'install' | 'update', flags: [string, string | boolean][]) {
    const stdout = vi.spyOn(process.stdout, 'write').mockReturnValue(true)
    await dispatch(['skills', verb], {
      flags: new Map(flags),
      client: new RuntimeClient(PROFILE, undefined, null, null, 'orca'),
      cwd: HOME,
      json: false
    })
    return String(stdout.mock.calls[0]?.[0])
  }

  it.each(['install', 'update'] as const)('explains how to run %s locally', async (verb) => {
    const command = resolveInvokedCliCommand()
    expect(await output(verb, [])).toContain(`Usage: ${command} skills ${verb} --skill`)
    vi.stubEnv('AGENT_LOFT_CLI_CWD', '/forwarded')
    await expect(
      output(verb, [
        ['all', true],
        ['dry-run', true]
      ])
    ).rejects.toThrow(
      `This shell forwards commands to the Agent Loft host. Run \`${command} skills ${verb}\``
    )
    expect(localBundledSkillInput).not.toHaveBeenCalled()
  })

  it('shows a missing skill by its original ID without starting installation', async () => {
    vi.mocked(previewBundledSkillInstall).mockResolvedValue({ ...planFor(), skills: [] })
    expect(
      await output('update', [
        ['skill', NAME],
        ['dry-run', true]
      ])
    ).toContain(`Install it with: ${resolveInvokedCliCommand()} skills install --skill ${NAME}`)
    expect(installBundledSkills).not.toHaveBeenCalled()
  })

  it('names Agent Loft when there were no installed skills', async () => {
    vi.mocked(previewBundledSkillInstall).mockResolvedValue({ ...planFor(), skills: [] })
    vi.mocked(installBundledSkills).mockResolvedValue({ scope: 'global', skills: [] })
    expect(await output('update', [['all', true]])).toContain(
      'No Agent Loft skills are installed here'
    )
  })

  it.each(['in-place', 'moved-aside'] as const)('names the retained %s copy once', (source) => {
    const message = describeOutcomeOpLines(
      NAME,
      {
        path: SHARED,
        kind: 'replace',
        status: 'failed',
        backupRefusal: { path: FORMER, source, onlyNotice: true }
      },
      BACKUP
    ).join(' ')
    expect(message).toContain(FORMER)
    expect(message).toContain("Agent Loft won't")
  })
})
