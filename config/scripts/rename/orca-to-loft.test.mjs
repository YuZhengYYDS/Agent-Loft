// The rename must not touch persisted names, env names, the plugin SDK or upstream names, and must not
// match inside unrelated words. A wrong match here silently loses user data after C1–C5.
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { analyzeFile, applyMatches } from './rename-match.mjs'
import { FROZEN_FILE, STAGES, STEM_RE, frozenValuesFrom, renameTokens } from './rename-rules.mjs'
import { treeContext } from './orca-to-loft.mjs'

const REPO = path.resolve(import.meta.dirname, '../../..')

const SAMPLE = `import { x } from './orca-session-address'
import { LEGACY_STORAGE_WEB_UI_V1 } from '../legacy/orca-persisted-names'
import { run } from '@orca/process-host'
// Orca keeps errorCategory, optionsOrCallback and ancestorCache.
export class OrcaRuntimeService {}
const ORCA_SIDEBAR_INPUTS_IS_MAIN = isOrcaSessionId(orcadState, OrcadMigrationManifest)
const home = process.env.ORCA_USER_DATA_PATH ?? ''
const ui = localStorage.getItem('orca.web.ui.v1')
window.dispatchEvent(new Event('orca:bots-changed'))
const itemId = \`orca:\${kind}\`
const actor = { kind: 'orca' }
const api = window.orca
const pinned = 'ORCA_COMPUTER_USE_SCK_SCREENSHOTS'
const link = 'https://github.com/stablyai/orca/issues/1'
const preview = 'orca-preview://file'
const trusted = settings.trustedOrcaHooks
const re = /^orca:/
const lockName = /^orca-tc-[0-9]+[.]lease$/
`

function sampleContext() {
  const files = [
    'src/shared/x/sample.ts',
    'src/shared/x/orca-session-address.ts',
    'src/shared/legacy/orca-persisted-names.ts'
  ]
  const frozen = [
    "export const LEGACY_STORAGE_WEB_UI_V1 = 'orca.web.ui.v1'",
    "export const LEGACY_ITEM_ID_PREFIX = 'orca:'",
    "export const LEGACY_ACTOR_KIND = 'orca'",
    "export const LEGACY_SETTINGS_KEYS = ['trustedOrcaHooks'] as const"
  ].join('\n')
  const texts = new Map([
    ['src/shared/x/sample.ts', SAMPLE],
    ['src/shared/x/orca-session-address.ts', 'export const x = 1\n'],
    [FROZEN_FILE, frozen]
  ])
  return treeContext(files, texts)
}

// The match covering the first orca/Orca/ORCA inside `needle`.
const at = (matches, needle) => {
  const start = SAMPLE.indexOf(needle) + needle.search(/orca|Orca|ORCA/)
  return matches.find((m) => m.start <= start && m.end > start)
}

describe('orca-to-loft matcher', () => {
  it('matches case-sensitively on word and camel-case boundaries', () => {
    expect(
      renameTokens(
        'errorCategory optionsOrCallback ancestorCache WorkspaceSelectorCandidate orcas Orcadian'
      )
    ).toBe(
      'errorCategory optionsOrCallback ancestorCache WorkspaceSelectorCandidate orcas Orcadian'
    )
    expect(
      renameTokens(
        'OrcaRuntimeService isOrcaSessionId orcaSessionId OrcadMigrationManifest execOrcadRemote orcad ORCAD_INSTALL ORCA_BLANK orca-profiles creator_orca_session_id'
      )
    ).toBe(
      'LoftRuntimeService isLoftSessionId loftSessionId LoftdMigrationManifest execLoftdRemote loftd LOFTD_INSTALL LOFT_BLANK loft-profiles creator_loft_session_id'
    )
  })

  it('gives every match the stage and target of the naming table', () => {
    const ctx = sampleContext()
    const matches = analyzeFile('src/shared/x/sample.ts', SAMPLE, { ...ctx, fileWords: new Set() })
    const pick = (needle) => {
      const m = at(matches, needle)
      return m && [m.stage, m.category, m.to]
    }
    expect(pick("'./orca-session-address'")).toEqual(['c2', 'import', './loft-session-address'])
    expect(pick("'../legacy/orca-persisted-names'")).toEqual([null, 'import-unchanged', null])
    expect(pick('@orca/process-host')).toEqual(['c1', 'package', '@agent-loft/'])
    expect(pick('// Orca keeps')).toEqual(['c5', 'prose', 'Agent Loft'])
    expect(pick('class OrcaRuntimeService')).toEqual(['c3', 'identifier', 'Loft'])
    expect(pick('ORCA_SIDEBAR_INPUTS_IS_MAIN')).toEqual(['c3', 'identifier', 'LOFT'])
    expect(pick('orcadState')).toEqual(['c3', 'identifier', 'loftd'])
    expect(pick('ORCA_USER_DATA_PATH')).toEqual([null, 'env', 'AGENT_LOFT_USER_DATA_PATH'])
    expect(pick("'orca.web.ui.v1'")).toEqual([null, 'persisted', null])
    expect(pick("'orca:bots-changed'")).toEqual(['c4', 'string', 'loft'])
    expect(pick('`orca:${kind}`')).toEqual([null, 'persisted', null])
    expect(pick("kind: 'orca'")).toEqual([null, 'persisted', null])
    expect(pick('window.orca')).toEqual([null, 'plugin-sdk', null])
    expect(pick('ORCA_COMPUTER_USE_SCK_SCREENSHOTS')).toEqual([null, 'keep', null])
    expect(pick('stablyai/orca/issues')).toEqual([null, 'keep', null])
    expect(pick('orca-preview://')).toEqual(['c4', 'scheme', 'agent-loft'])
    expect(pick('trustedOrcaHooks')).toEqual([null, 'persisted-key', null])
    expect(pick('/^orca:/')).toEqual([null, 'persisted', null])
    expect(pick('/^orca-tc-')).toEqual(['c4', 'regex', 'loft'])
    // No match inside errorCategory, optionsOrCallback or ancestorCache.
    expect(matches.filter((m) => /error|options|ancestor/.test(m.from))).toEqual([])
  })

  it('is idempotent: after every stage ran once, no stage finds anything', () => {
    const ctx = sampleContext()
    let text = SAMPLE
    const file = 'src/shared/x/sample.ts'
    for (const stage of STAGES) {
      text = applyMatches(text, analyzeFile(file, text, { ...ctx, fileWords: new Set() }), stage)
    }
    expect(text).toContain("localStorage.getItem('orca.web.ui.v1')")
    expect(text).toContain('`orca:${kind}`')
    expect(text).toContain("new Event('loft:bots-changed')")
    expect(text).toContain("'agent-loft-preview://file'")
    const again = analyzeFile(file, text, { ...ctx, fileWords: new Set() })
    expect(again.filter((m) => m.stage)).toEqual([])
  })

  it('keeps runtime identifier-shaped strings out of C3 while renaming type-level keys and spyOn', () => {
    const snippet = [
      "type Col = 'orca_session_id' | 'provider_session_id'",
      "const col = sqlFor('orca_session_id')",
      "const envPrefix = 'ORCA_MCP_STDIO_TARGET_'",
      "const hookMarker = 'ORCA_AGENT_HOOK_'",
      "const wireErr = 'orcad_migration_catalog_state_unsupported'",
      "const i18nKey = t('updateOrca')",
      "const tabField = copiedField(v, 'orcaTabId')",
      "const op = 'orcaComment'",
      "const row = { _orcaLifecycleRejection: { code: 'x' }, orcaComment: () => {}, orcaBot: '1', __ORCA_WEB_CLIENT__: true }",
      'const winEnv = { orca_user_data_path: "x", Orca_User_Data_Path: "y", orca_mcp_stdio_target_0: "c" }',
      'const probePids = process.env.ORCAD_TEST_PROBE_PIDS',
      'const knownEnv = process.env.ORCA_USER_DATA_PATH',
      "type Picked = Pick<KnownEnv, 'id' | 'orcadDeployment'>",
      "type PickedCoupled = Pick<AppState, 'orcaProfileAuthStatus'>",
      "type Omitted = Omit<KnownEnv, 'orcaMcpServerNames'>",
      "type Indexed = AcpLaunch['orcaMcpServerNames']",
      "vi.spyOn(svc, 'orcaMethod')"
    ].join('\n')
    const file = 'src/shared/x/sample.ts'
    const ctx = treeContext(
      [file, FROZEN_FILE],
      new Map([
        [file, snippet],
        [FROZEN_FILE, '']
      ])
    )
    const matches = analyzeFile(file, snippet, { ...ctx, fileWords: new Set() })
    const byLine = (needle) => {
      const idx = snippet.indexOf(needle) + needle.search(/orca|Orca|ORCA/)
      const m = matches.find((x) => x.start <= idx && x.end > idx)
      return m && [m.stage, m.category]
    }
    // Runtime strings must NOT be moved to C3 (held as bare-orca or left for C4)
    expect(byLine("type Col = 'orca_session_id'")).toEqual([null, 'bare-orca'])
    expect(byLine("sqlFor('orca_session_id')")).toEqual([null, 'bare-orca'])
    expect(byLine("'ORCA_MCP_STDIO_TARGET_'")).toEqual(['c4', 'string'])
    expect(byLine("'ORCA_AGENT_HOOK_'")).toEqual(['c4', 'string'])
    expect(byLine("'orcad_migration_catalog_state_unsupported'")).toEqual(['c4', 'string'])
    expect(byLine("t('updateOrca')")).toEqual(['c4', 'string'])
    expect(byLine("copiedField(v, 'orcaTabId')")).toEqual(['c4', 'string'])
    expect(byLine("const op = 'orcaComment'")).toEqual(['c4', 'string'])
    // String-coupled code keys stay held out of C3 alongside their runtime strings
    expect(byLine('_orcaLifecycleRejection:')).toEqual([null, 'string-coupled-key'])
    expect(byLine('orcaComment: () =>')).toEqual([null, 'string-coupled-key'])
    expect(byLine("orcaBot: '1'")).toEqual([null, 'string-coupled-key'])
    expect(byLine('__ORCA_WEB_CLIENT__:')).toEqual([null, 'string-coupled-key'])
    expect(byLine('orca_user_data_path:')).toEqual([null, 'env'])
    expect(byLine('Orca_User_Data_Path:')).toEqual([null, 'env'])
    expect(byLine('orca_mcp_stdio_target_0:')).toEqual([null, 'env'])
    expect(byLine('process.env.ORCAD_TEST_PROBE_PIDS')).toEqual([null, 'env'])
    expect(byLine("Pick<AppState, 'orcaProfileAuthStatus'>")).toEqual(['c4', 'string'])
    // Type-level property keys and spyOn method names move with C3 identifiers
    expect(byLine("'orcadDeployment'")).toEqual(['c3', 'identifier-string'])
    expect(byLine("'orcaMcpServerNames'>")).toEqual(['c3', 'identifier-string'])
    expect(byLine("AcpLaunch['orcaMcpServerNames']")).toEqual(['c3', 'identifier-string'])
    expect(byLine("vi.spyOn(svc, 'orcaMethod')")).toEqual(['c3', 'identifier-string'])

    const afterC3 = applyMatches(snippet, matches, 'c3')
    expect(afterC3).toContain("sqlFor('orca_session_id')")
    expect(afterC3).toContain("'ORCA_MCP_STDIO_TARGET_'")
    expect(afterC3).toContain("'ORCA_AGENT_HOOK_'")
    expect(afterC3).toContain("'orcad_migration_catalog_state_unsupported'")
    expect(afterC3).toContain("t('updateOrca')")
    expect(afterC3).toContain("const op = 'orcaComment'")
    expect(afterC3).toContain('_orcaLifecycleRejection:')
    expect(afterC3).toContain('orcaComment: () =>')
    expect(afterC3).toContain("orcaBot: '1'")
    expect(afterC3).toContain('__ORCA_WEB_CLIENT__: true')
    expect(afterC3).toContain('orca_user_data_path:')
    expect(afterC3).toContain('Orca_User_Data_Path:')
    expect(afterC3).toContain('orca_mcp_stdio_target_0:')
    expect(afterC3).toContain('process.env.ORCAD_TEST_PROBE_PIDS')
    expect(afterC3).toContain("Pick<AppState, 'orcaProfileAuthStatus'>")
    expect(afterC3).toContain("Pick<KnownEnv, 'id' | 'loftdDeployment'>")
    expect(afterC3).toContain("Omit<KnownEnv, 'loftMcpServerNames'>")
    expect(afterC3).toContain("AcpLaunch['loftMcpServerNames']")
    expect(afterC3).toContain("vi.spyOn(svc, 'loftMethod')")
  })

  it('reads the frozen file, whose export names the rename cannot change', () => {
    const text = readFileSync(path.join(REPO, FROZEN_FILE), 'utf8')
    const exported = [...text.matchAll(/^export const (\w+)/gm)].map((m) => m[1])
    expect(exported.filter((name) => new RegExp(STEM_RE.source).test(name))).toEqual([])
    const values = frozenValuesFrom(text)
    expect(values).toContain('orca.web.ui.v1')
    expect(values).toContain('orca_session_id:')
    expect(values).toContain('persist:orca-browser-v1-')
  })
})
