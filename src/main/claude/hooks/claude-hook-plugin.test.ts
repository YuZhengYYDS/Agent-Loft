import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setAppEnvironment } from '../../../shared/app-lifecycle/app-environment'
import { CLAUDE_MANAGED_HOOK_COMMAND_PATTERN } from '../../../shared/agent-hook-listener/providers/claude/claude-hook-plugin'
import { wrapWindowsDirectCmdHookCommand } from '../../agent-hooks/installation/commands/windows-direct-cmd-hook-command'
import { getRemoteManagedEventCommand, getWindowsManagedLifecycleHook } from './hook-settings'
import { publishClaudeHookPlugin } from './claude-hook-plugin'

// The pane's claude shell function greps settings.json text with this pattern so it never loads Agent Loft's hooks twice.
const detects = (command: string): boolean =>
  new RegExp(CLAUDE_MANAGED_HOOK_COMMAND_PATTERN).test(
    JSON.stringify({ hooks: { Stop: [{ hooks: [{ type: 'command', command }] }] } }, null, 2)
  )

describe('CLAUDE_MANAGED_HOOK_COMMAND_PATTERN', () => {
  it('recognizes every command form Agent Loft writes for Claude', () => {
    const posix = '/home/u/.orca/agent-hooks/claude-hook.sh'
    const nativeExe = 'C:\\Users\\u\\.orca\\agent-hooks\\orca-agent-hook.exe'
    const encoded = getWindowsManagedLifecycleHook(
      'C:\\Users\\Zoë & Co\\.orca\\agent-hooks\\claude-hook.cmd'
    ).command

    expect(encoded).toMatch(/^\S+powershell\.exe -NoProfile -EncodedCommand \S+$/)
    expect(detects(encoded)).toBe(true)
    expect(detects(getRemoteManagedEventCommand('Stop', posix))).toBe(true)
    expect(detects(getRemoteManagedEventCommand('PostCompact', posix))).toBe(true)
    expect(
      detects(
        getWindowsManagedLifecycleHook('C:\\Users\\u\\.orca\\agent-hooks\\claude-hook.cmd').command
      )
    ).toBe(true)
    expect(detects(`${wrapWindowsDirectCmdHookCommand(nativeExe)} claude`)).toBe(true)
    expect(detects(nativeExe)).toBe(true)
    expect(detects('C:\\Users\\u\\.orca\\agent-hooks\\claude-hook.cmd')).toBe(true)
  })

  it("leaves a user's own hooks alone", () => {
    expect(detects('/usr/local/bin/notify.sh --stop')).toBe(false)
    expect(detects('powershell.exe -NoProfile -EncodedCommand SQBuAHYAbwBrAGUA')).toBe(false)
  })
})

describe('publishClaudeHookPlugin', () => {
  const hooks = { Stop: [{ hooks: [{ type: 'command' as const, command: 'x' }] }] }
  const read = (path: string): unknown => JSON.parse(readFileSync(path, 'utf8'))
  let userData: string
  beforeEach(() => {
    userData = mkdtempSync(join(tmpdir(), 'agent-loft-hook-plugin-'))
    setAppEnvironment({
      getPath: () => userData,
      getAppPath: () => userData,
      getVersion: () => '0.0.0',
      isPackaged: () => true,
      onWillQuit: () => {},
      exit: () => {},
      getAppMetrics: () => []
    })
  })
  afterEach(() => rmSync(userData, { recursive: true, force: true }))

  it('writes only the agent-loft folder on a fresh profile', async () => {
    publishClaudeHookPlugin('claude', () => hooks)
    const root = join(userData, 'claude-hook-plugin')
    await vi.waitFor(() =>
      expect(existsSync(join(root, 'agent-loft-status-hooks/hooks/hooks.json'))).toBe(true)
    )
    expect(readdirSync(root)).toEqual(['agent-loft-status-hooks'])
  })

  it('keeps a 1.7.0 folder current for panes that still load it', async () => {
    const legacy = join(userData, 'claude-hook-plugin/orca-status-hooks/hooks/hooks.json')
    mkdirSync(dirname(legacy), { recursive: true })
    writeFileSync(legacy, '{"hooks":{}}')
    publishClaudeHookPlugin('claude', () => hooks)
    await vi.waitFor(() => expect(read(legacy)).toEqual({ hooks }))
    expect(
      read(join(userData, 'claude-hook-plugin/agent-loft-status-hooks/hooks/hooks.json'))
    ).toEqual({ hooks })
  })
})
