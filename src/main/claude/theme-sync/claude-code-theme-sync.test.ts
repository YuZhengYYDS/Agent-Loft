import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  LEGACY_CLAUDE_THEME_FILE,
  LEGACY_CLAUDE_THEME_SETTING,
  LEGACY_PRODUCT_NAME
} from '../../../shared/legacy/orca-persisted-names'
import { LOFT_AGENT_CONFIG_NAMES, LOFT_PRODUCT_NAME } from '../../../shared/loft-persisted-names'
import { syncClaudeCodeThemeConfigDirs } from './claude-code-theme-sync'

let home: string
let configDir: string
const userData = '/tmp/loft-theme-profile'

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'loft-claude-theme-'))
  configDir = join(home, '.claude')
  mkdirSync(join(configDir, 'themes'), { recursive: true })
  vi.stubEnv('HOME', home)
  vi.stubEnv('CLAUDE_CONFIG_DIR', configDir)
})

afterEach(() => {
  vi.unstubAllEnvs()
  rmSync(home, { recursive: true, force: true })
})

const readJson = (path: string): Record<string, unknown> => JSON.parse(readFileSync(path, 'utf8'))
const settingsPath = (): string => join(configDir, 'settings.json')
const legacyTheme = (): string => join(configDir, 'themes', LEGACY_CLAUDE_THEME_FILE)
const newTheme = (): string => join(configDir, 'themes', LOFT_AGENT_CONFIG_NAMES.claudeThemeFile)

function seed(selected: string, legacyName = LEGACY_PRODUCT_NAME): void {
  writeFileSync(settingsPath(), `${JSON.stringify({ model: 'opus', theme: selected }, null, 2)}\n`)
  writeFileSync(legacyTheme(), JSON.stringify({ name: legacyName, base: 'light', overrides: {} }))
  // 1.7.x's record of what it replaced, already moved by 1.8.0/home-dot-folder.
  mkdirSync(join(home, '.agent-loft'), { recursive: true })
  writeFileSync(
    join(home, '.agent-loft', 'claude-theme-sync.json'),
    JSON.stringify({ [configDir]: { owner: userData, previousTheme: 'dark' } })
  )
}

const enabled = {
  enabled: true as const,
  theme: { name: LOFT_PRODUCT_NAME, base: 'dark', overrides: { text: '#ffffff' } }
}

describe('Claude Code theme selected by 1.7.x', () => {
  it('moves the selection to the new theme and drops the old file; a rerun changes nothing', async () => {
    seed(LEGACY_CLAUDE_THEME_SETTING)

    await syncClaudeCodeThemeConfigDirs(enabled, userData)

    expect(readJson(settingsPath())).toEqual({ model: 'opus', theme: 'custom:agent-loft' })
    expect(existsSync(legacyTheme())).toBe(false)
    expect(readJson(newTheme())).toMatchObject({ name: LOFT_PRODUCT_NAME, base: 'dark' })
    const record = readJson(join(home, '.agent-loft', 'claude-theme-sync.json'))
    expect(record[configDir]).toEqual({ owner: userData, previousTheme: 'dark' })

    const settings = readFileSync(settingsPath(), 'utf8')
    await syncClaudeCodeThemeConfigDirs(enabled, userData)
    expect(readFileSync(settingsPath(), 'utf8')).toBe(settings)
  })

  it('restores the theme it replaced when the sync is off', async () => {
    seed(LEGACY_CLAUDE_THEME_SETTING)

    await syncClaudeCodeThemeConfigDirs({ enabled: false, terminalBase: 'dark' }, userData)

    expect(readJson(settingsPath())).toEqual({ model: 'opus', theme: 'dark' })
    expect(existsSync(legacyTheme())).toBe(false)
  })

  it("leaves the user's own selection and a theme file it did not write alone", async () => {
    seed('custom:mine')
    await syncClaudeCodeThemeConfigDirs(enabled, userData)
    expect(readJson(settingsPath()).theme).toBe('custom:mine')
    expect(existsSync(legacyTheme())).toBe(false)

    seed(LEGACY_CLAUDE_THEME_SETTING, 'My theme')
    await syncClaudeCodeThemeConfigDirs(enabled, userData)
    expect(readJson(settingsPath()).theme).toBe(LEGACY_CLAUDE_THEME_SETTING)
    expect(readJson(legacyTheme()).name).toBe('My theme')
  })
})
