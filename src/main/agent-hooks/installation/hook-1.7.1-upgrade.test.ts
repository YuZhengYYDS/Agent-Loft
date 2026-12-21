import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { setAppEnvironment } from '../../../shared/app-lifecycle/app-environment'
import { moveAgentHooksFolder } from '../../legacy-migration/agent-hooks-folder-step'
import { runStartupMigrations } from '../../legacy-migration/startup-migrations'
import { MANAGED_AGENT_HOOK_INSTALLERS } from './managed-agent-hook-registry'
import posixFixture from './__fixtures__/hooks-1.7.1/posix.json'
import windowsFixture from './__fixtures__/hooks-1.7.1/win.json'
import codexCommands from './__fixtures__/hooks-1.7.1/codex-commands.json'
import { createManagedCommandMatcher } from './commands/managed-hook-command-matching'

type Fixture = { agents: Record<string, Record<string, string>> }
type HookService = {
  install(options?: never): unknown
  getStatus(): { state: string } | Promise<{ state: string }>
  remove(): unknown
}

// The config files 1.7.1 wrote, generated from the v1.7.1 tag (see __fixtures__/hooks-1.7.1/README.md).
const FIXTURES: Record<'posix' | 'win32', Fixture> = { posix: posixFixture, win32: windowsFixture }

const SERVICES: Record<string, () => Promise<HookService>> = {
  claude: async () => (await import('../../claude/hook-service')).claudeHookService,
  openclaude: async () => (await import('../../openclaude/hook-service')).openClaudeHookService,
  qoder: async () => (await import('../../qoder/hook-service')).qoderHookService,
  'qoder-cn': async () => (await import('../../qoder/hook-service')).qoderCnHookService,
  'qwen-code': async () => (await import('../../qwen-code/hook-service')).qwenCodeHookService,
  codebuddy: async () => (await import('../../codebuddy/hook-service')).codebuddyHookService,
  gemini: async () => (await import('../../gemini/hook-service')).geminiHookService,
  cursor: async () => (await import('../../cursor/hook-service')).cursorHookService,
  grok: async () => (await import('../../grok/hook-service')).grokHookService,
  droid: async () => (await import('../../droid/hook-service')).droidHookService,
  copilot: async () => (await import('../../copilot/hook-service')).copilotHookService,
  antigravity: async () => (await import('../../antigravity/hook-service')).antigravityHookService,
  'command-code': async () =>
    (await import('../../command-code/hook-service')).commandCodeHookService,
  devin: async () => (await import('../../devin/hook-service')).devinHookService,
  kimi: async () => (await import('../../kimi/hook-service')).kimiHookService,
  muse: async () => (await import('../../muse/hook-service')).museHookService,
  zcode: async () => (await import('../../zcode/hook-service')).zcodeHookService,
  dsh: async () => (await import('../../dsh/hook-service')).dshHookService,
  jcode: async () => (await import('../../jcode/hook-service')).jcodeHookService,
  kiro: async () => (await import('../../kiro/hook-service')).kiroHookService
}

const CLAUDE_FAMILY = new Set([
  'claude',
  'openclaude',
  'qoder',
  'qoder-cn',
  'qwen-code',
  'codebuddy'
])
const MANAGED_REFERENCE = /agent-hooks[\\/]+[A-Za-z-]+(?:\.(?:sh|cmd|exe)|-hook)/g
const USER_COMMAND = 'echo mine'

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) {
      walk(path, out)
    } else if (entry.isFile()) {
      out.push(path)
    }
  }
  return out
}

function withDecodedPowerShell(text: string): string {
  const decoded = [...text.matchAll(/-EncodedCommand\s+([A-Za-z0-9+/=]+)/g)].map((match) =>
    Buffer.from(match[1], 'base64').toString('utf16le')
  )
  return [text, ...decoded].join('\n')
}

function managedReferences(text: string): number {
  return (withDecodedPowerShell(text).match(MANAGED_REFERENCE) ?? []).length
}

function configReferences(home: string): Record<string, number> {
  const counts: Record<string, number> = {}
  for (const file of walk(home)) {
    const rel = relative(home, file).replaceAll('\\', '/')
    if (
      rel.startsWith('appdata/') ||
      file.endsWith('.bak') ||
      /\.(?:sh|cmd|installed)$/.test(rel)
    ) {
      continue
    }
    const count = managedReferences(readFileSync(file, 'utf8'))
    if (count > 0) {
      counts[rel.replace(/^\.orca\//, '.agent-loft/')] = count
    }
  }
  return counts
}

function hookTables(
  home: string,
  paths: string[]
): { path: string; hooks: Record<string, unknown[]> }[] {
  return paths.flatMap((path) => {
    try {
      const json = JSON.parse(readFileSync(join(home, path), 'utf8')) as {
        hooks?: Record<string, unknown>
      }
      const hooks = json.hooks
      const isTable =
        hooks !== undefined &&
        typeof hooks === 'object' &&
        !Array.isArray(hooks) &&
        Object.values(hooks).every(Array.isArray)
      return isTable ? [{ path, hooks: hooks as Record<string, unknown[]> }] : []
    } catch {
      return []
    }
  })
}

const isManaged = (entry: unknown): boolean => managedReferences(JSON.stringify(entry)) > 0

function asUserEntry(entry: unknown): unknown {
  const walkValue = (value: unknown): unknown => {
    if (Array.isArray(value)) {
      return value.map(walkValue)
    }
    if (value && typeof value === 'object') {
      return Object.fromEntries(
        Object.entries(value).map(([key, inner]) => [
          key,
          ['command', 'bash', 'powershell', 'cmd'].includes(key) ? USER_COMMAND : walkValue(inner)
        ])
      )
    }
    return value
  }
  return walkValue(entry)
}

function setAppHome(home: string): void {
  setAppEnvironment({
    getPath: (name: string) => join(home, 'appdata', name),
    getAppPath: () => join(home, 'app'),
    getVersion: () => '1.8.0',
    isPackaged: () => false,
    onWillQuit: () => {},
    exit: () => {},
    getAppMetrics: () => []
  } as never)
}

const installAs = (name: string, service: HookService): unknown =>
  service.install((name === 'claude' ? { claudeVersion: '2.1.150' } : undefined) as never)

const realPlatform = process.platform
const roots: string[] = []

function freshHome(): string {
  const home = mkdtempSync(join(tmpdir(), 'loft-hook-1.7.1-'))
  roots.push(home)
  vi.stubEnv('HOME', home)
  vi.stubEnv('USERPROFILE', home)
  vi.stubEnv('AGENT_LOFT_DISABLE_MACOS_LOGIN_SHELL', '1')
  setAppHome(home)
  return home
}

afterEach(() => {
  Object.defineProperty(process, 'platform', { value: realPlatform })
  vi.unstubAllEnvs()
  for (const root of roots.splice(0)) {
    rmSync(root, { recursive: true, force: true })
  }
})

function writeFixture(home: string, files: Record<string, string>, userHooks: boolean): string[] {
  const configs: string[] = []
  for (const [rel, text] of Object.entries(files)) {
    let content = text.split('{{HOME}}').join(home)
    if (userHooks) {
      try {
        const json = JSON.parse(content) as { hooks?: Record<string, unknown[]> }
        if (json.hooks && !Array.isArray(json.hooks)) {
          for (const entries of Object.values(json.hooks)) {
            entries.push(asUserEntry(entries[0]))
          }
          content = JSON.stringify(json, null, 1)
        }
      } catch {
        // TOML and YAML configs carry no user entry here.
      }
    }
    const path = join(home, rel)
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, content)
    configs.push(rel)
  }
  return configs
}

function asyncPermissionEntries(home: string, rel: string): { async?: boolean; command: string }[] {
  const json = JSON.parse(readFileSync(join(home, rel), 'utf8')) as {
    hooks: Record<string, { hooks: { async?: boolean; command: string }[] }[]>
  }
  return (json.hooks.PermissionRequest ?? [])
    .flatMap((entry) => entry.hooks)
    .filter((hook) => managedReferences(hook.command) > 0)
}

describe.each(['posix', 'win32'] as const)('upgrading from 1.7.1 hook files (%s)', (platform) => {
  const fixture = FIXTURES[platform]
  // The folder rewrite always runs before an install; only Claude's matrix also covers it not having run.
  const cases = Object.keys(fixture.agents).flatMap((key) =>
    (['before', 'after'] as const)
      .filter((stage) => stage === 'after' || CLAUDE_FAMILY.has(key.replace(/-async$/, '')))
      .map((stage) => [key, stage] as const)
  )

  it.each(cases)(
    '%s, %s the folder rewrite: one managed entry per event, async kept, user hooks kept, status installed, remove leaves none',
    async (key, stage) => {
      const name = key.replace(/-async$/, '')
      const isAsync = key.endsWith('-async')
      const load = SERVICES[name]
      Object.defineProperty(process, 'platform', {
        value: platform === 'win32' ? 'win32' : realPlatform
      })

      const reference = freshHome()
      const service = await load()
      await installAs(name, service)
      const expectedReferences = configReferences(reference)
      const expectedStatus = (await service.getStatus()).state
      const expectedStatusLine = readStatusLine(reference, name)
      vi.unstubAllEnvs()

      const home = freshHome()
      const configs = writeFixture(home, fixture.agents[key], true)

      if (stage === 'after') {
        moveAgentHooksFolder({
          homeDir: home,
          env: {},
          platform: platform === 'win32' ? 'win32' : 'darwin',
          log: () => {}
        })
      }
      const tablePaths = (stage === 'after' ? configs.map(movedPath) : configs).filter(
        (rel) => !rel.includes('agent-hooks/')
      )
      const userEntries = new Map(
        hookTables(home, tablePaths).flatMap(({ path, hooks }) =>
          Object.entries(hooks).map(
            ([event, entries]) =>
              [`${path}:${event}`, entries.filter((entry) => !isManaged(entry))] as const
          )
        )
      )

      await installAs(name, service)

      expect(configReferences(home)).toEqual(expectedReferences)
      expect((await service.getStatus()).state).toBe(expectedStatus)
      for (const { path, hooks } of hookTables(home, tablePaths)) {
        for (const [event, entries] of Object.entries(hooks)) {
          expect(entries.filter(isManaged), event).toHaveLength(1)
          const seeded = userEntries.get(`${path}:${event}`)
          if (seeded) {
            expect(entries.filter((entry) => !isManaged(entry))).toEqual(seeded)
          }
        }
      }
      if (CLAUDE_FAMILY.has(name)) {
        const settings = tablePaths.find((rel) => rel.endsWith('settings.json'))!
        const permission = asyncPermissionEntries(home, settings)
        expect(permission).toHaveLength(1)
        expect(permission[0].async === true).toBe(isAsync)
        if (isAsync && platform === 'posix') {
          expect(permission[0].command.startsWith('export AGENT_LOFT_HOOK_ASYNC=1; ')).toBe(true)
        }
        expect(readFileSync(join(home, settings), 'utf8')).not.toMatch(
          /ORCA_HOOK_ASYNC|ORCA_HOOK_AGENT_PID/
        )
        expect(readStatusLine(home, name)).toEqual(expectedStatusLine)
      }

      await service.remove()
      expect(configReferences(home)).toEqual({})
      for (const { path, hooks } of hookTables(home, tablePaths)) {
        for (const [event, entries] of Object.entries(hooks)) {
          expect(entries.filter(isManaged)).toHaveLength(0)
          const seeded = userEntries.get(`${path}:${event}`)
          if (seeded) {
            expect(entries).toEqual(seeded)
          }
        }
      }
    }
  )
})

function movedPath(rel: string): string {
  return rel.replace(/^\.orca\//, '.agent-loft/')
}

function readStatusLine(home: string, name: string): unknown {
  if (name !== 'claude') {
    return undefined
  }
  const json = JSON.parse(readFileSync(join(home, '.claude', 'settings.json'), 'utf8')) as {
    statusLine?: { command?: string }
  }
  return json.statusLine?.command?.split(home).join('{{HOME}}')
}

describe('first start after the 1.7.1 upgrade', () => {
  it('runs the startup migrations, then the Claude install: one entry per event, async kept', async () => {
    const home = freshHome()
    const userData = join(home, 'userData')
    mkdirSync(userData, { recursive: true })
    writeFixture(home, FIXTURES.posix.agents['claude-async'], true)
    mkdirSync(join(home, '.orca', 'agent-hooks'), { recursive: true })
    writeFileSync(join(home, '.orca', 'agent-hooks', 'claude-hook.sh'), '#!/bin/sh\nexit 0\n')

    const result = runStartupMigrations({ userDataPath: userData, caller: 'cli', homeDir: home })
    expect(result.blocking).toBeNull()

    const claude = MANAGED_AGENT_HOOK_INSTALLERS.find(([agent]) => agent === 'claude')!
    await claude[1]({ cliVersion: '2.1.150' })

    const settings = '.claude/settings.json'
    const json = JSON.parse(readFileSync(join(home, settings), 'utf8')) as {
      hooks: Record<string, unknown[]>
    }
    for (const [event, entries] of Object.entries(json.hooks)) {
      expect(entries.filter(isManaged), event).toHaveLength(1)
    }
    expect(JSON.stringify(json.hooks.PreToolUse)).toContain(USER_COMMAND)
    const permission = asyncPermissionEntries(home, settings)
    expect(permission).toHaveLength(1)
    expect(permission[0].async).toBe(true)
    expect(permission[0].command.startsWith('export AGENT_LOFT_HOOK_ASYNC=1; ')).toBe(true)
  })
})

describe('Codex hooks 1.7.1 wrote', () => {
  it.each(Object.entries(codexCommands.commands))(
    'treats the %s command as its own, so the form-4 reconcile replaces it',
    (_label, command) => {
      expect(createManagedCommandMatcher('codex-hook.sh')(command)).toBe(true)
    }
  )
})
