import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { RuntimeClient } from '../runtime/client'
import { dispatch, HANDLER_COMMAND_KEYS } from '../dispatch/dispatch'
import { HANDLER_GROUPS } from '../dispatch/handler-group-manifest'

function client(isRemote = false) {
  const call = vi.fn(async () => ({
    id: 'r1',
    ok: true,
    result: {
      skills: [
        {
          id: 'home:demo',
          name: 'demo',
          description: 'A demo skill',
          providers: ['claude'],
          sourceKind: 'home',
          sourceLabel: '~/.claude/skills',
          path: '/secret/path/SKILL.md'
        }
      ]
    },
    _meta: { runtimeId: 'rt' }
  }))
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the handler only calls client.call and reads isRemote.
  return { client: { isRemote, call } as unknown as RuntimeClient, call }
}

async function run(isRemote = false) {
  const log = vi.spyOn(console, 'log').mockImplementation(() => {})
  const { client: c, call } = client(isRemote)
  try {
    await dispatch(['skills', 'installed'], {
      flags: new Map(),
      client: c,
      cwd: '/work',
      json: true
    })
    return { out: log.mock.calls.map(([line]) => String(line)).join('\n'), call }
  } finally {
    log.mockRestore()
  }
}

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('skills installed without the cloud skill-sharing module', () => {
  it('keeps skills installed and drops skills share', () => {
    expect(HANDLER_COMMAND_KEYS.has('skills installed')).toBe(true)
    expect(HANDLER_COMMAND_KEYS.has('skills share')).toBe(false)
    const keys = HANDLER_GROUPS.flatMap((group) => group.keys)
    expect(keys).not.toContain('skills share')
    expect(HANDLER_GROUPS.map((group) => group.name)).not.toContain('skill-sharing')
    expect(existsSync(resolve(__dirname, 'skill-sharing.ts'))).toBe(false)
  })

  it('lists the installed skills on this machine', async () => {
    vi.stubEnv('ORCA_CLI_CWD', '')
    const { out, call } = await run()
    expect(call).toHaveBeenCalledWith('skills.discover', { cwd: '/work' })
    const parsed = JSON.parse(out) as { result: { skills: Record<string, unknown>[] } }
    expect(parsed.result.skills).toEqual([
      {
        id: 'home:demo',
        name: 'demo',
        description: 'A demo skill',
        providers: ['claude'],
        sourceKind: 'home',
        sourceLabel: '~/.claude/skills'
      }
    ])
  })

  it('refuses a forwarded call with a message that names no account or cloud', async () => {
    vi.stubEnv('ORCA_CLI_CWD', '')
    const remote = run(true)
    await expect(remote).rejects.toThrow(
      'skills installed lists the skills on the machine it runs on.'
    )
    await expect(remote).rejects.not.toThrow(/Orca|sign in|account|cloud/i)
  })

  it.each([
    [undefined, undefined, false],
    [undefined, '/legacy', true],
    ['/current', undefined, true],
    ['/current', '/legacy', true],
    ['', '/legacy', false],
    ['/current', '', true]
  ] as const)('checks CLI cwd %j over legacy %j locally and remotely', async (current, legacy, blocked) => {
    vi.stubEnv('AGENT_LOFT_CLI_CWD', current)
    vi.stubEnv('ORCA_CLI_CWD', legacy)
    const message = 'skills installed lists the skills on the machine it runs on.'
    if (blocked) {
      await expect(run()).rejects.toThrow(message)
    } else {
      expect((await run()).call).toHaveBeenCalledWith('skills.discover', { cwd: '/work' })
    }
    await expect(run(true)).rejects.toThrow(message)
  })

  it('leaves no Orca-account copy in the CLI skills sources', () => {
    const source = readFileSync(resolve(__dirname, 'skills-installed.ts'), 'utf8')
    expect(source).not.toMatch(/Sign in to Orca|Orca runtime|skills\.share|SkillCloud/)
  })
})
