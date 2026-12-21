// The rename must not touch persisted names, env names, the plugin SDK or upstream names, and must not
// match inside unrelated words. A wrong match here silently loses user data after C1–C5.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { LEGACY_WIRE_PROPERTY_KEYS } from '../../../src/shared/legacy/orca-persisted-names'
import { CURRENT_BY_LEGACY_WIRE_KEY } from '../../../src/shared/loft-property-keys'
import { analyzeFile, applyMatches } from './rename-match.mjs'
import { FROZEN_FILE, STAGES, STEM_RE, frozenValuesFrom, renameTokens } from './rename-rules.mjs'
import { main, parsePropertyAllowlist, treeContext } from './orca-to-loft.mjs'
import {
  C4B_ALLOWLIST_KEYS,
  C4B_DOC,
  C4B_EXPECTED_JSON,
  C4B_JSON,
  C4B_SCRIPT_PAIRS
} from './c4b-test-fixtures.mjs'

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
const lockName = /^orca-panel-[0-9]+[.]lock$/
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
    expect(pick('orca-preview://')).toEqual([null, 'url-scheme', null])
    expect(pick('trustedOrcaHooks')).toEqual([null, 'persisted-key', null])
    expect(pick('/^orca:/')).toEqual([null, 'persisted', null])
    expect(pick('/^orca-panel-')).toEqual(['c4', 'regex', 'loft'])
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
    expect(text).toContain("'orca-preview://file'")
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
        [
          FROZEN_FILE,
          "export const LEGACY_IDENTITY_SESSION_COLUMN = 'orca_session_id'\nexport const LEGACY_COPIED_TAB_REFERENCE_LABEL = 'orcaTabId'\n"
        ]
      ])
    )
    const matches = analyzeFile(file, snippet, { ...ctx, fileWords: new Set() })
    const byLine = (needle) => {
      const idx = snippet.indexOf(needle) + needle.search(/orca|Orca|ORCA/)
      const m = matches.find((x) => x.start <= idx && x.end > idx)
      return m && [m.stage, m.category]
    }
    // Runtime strings must NOT be moved to C3 (held out of both C3 and C4 as persisted/env/i18n/coupled)
    expect(byLine("type Col = 'orca_session_id'")).toEqual([null, 'persisted'])
    expect(byLine("sqlFor('orca_session_id')")).toEqual([null, 'persisted'])
    expect(byLine("'ORCA_MCP_STDIO_TARGET_'")).toEqual([null, 'env'])
    expect(byLine("'ORCA_AGENT_HOOK_'")).toEqual([null, 'env'])
    expect(byLine("'orcad_migration_catalog_state_unsupported'")).toEqual(['c4', 'string'])
    expect(byLine("t('updateOrca')")).toEqual([null, 'i18n-key'])
    expect(byLine("copiedField(v, 'orcaTabId')")).toEqual([null, 'persisted'])
    expect(byLine("const op = 'orcaComment'")).toEqual([null, 'string-coupled-key'])
    // String-coupled code keys stay held out of C3 alongside their runtime strings
    expect(byLine('_orcaLifecycleRejection:')).toEqual([null, 'string-coupled-key'])
    expect(byLine('orcaComment: () =>')).toEqual([null, 'string-coupled-key'])
    expect(byLine("orcaBot: '1'")).toEqual([null, 'string-coupled-key'])
    expect(byLine('__ORCA_WEB_CLIENT__:')).toEqual([null, 'string-coupled-key'])
    expect(byLine('orca_user_data_path:')).toEqual([null, 'env'])
    expect(byLine('Orca_User_Data_Path:')).toEqual([null, 'env'])
    expect(byLine('orca_mcp_stdio_target_0:')).toEqual([null, 'env'])
    expect(byLine('process.env.ORCAD_TEST_PROBE_PIDS')).toEqual([null, 'env'])
    // Coupled type-level property key stays out of both C3 and C4 (held as property-key)
    expect(byLine("Pick<AppState, 'orcaProfileAuthStatus'>")).toEqual([null, 'property-key'])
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

  it('refuses to rename property positions in C4 and C5 while keeping non-property renames', () => {
    const script = [
      '// Orca keeps connections alive.',
      "// Read x.orcaY, x?.orcaY, x['orcaY'], { orcaY: 1 }, const { orcaY } = obj",
      'const obj = {',
      "  orcaY: 'Open Orca',",
      "  'orca-key': 'orca:inner-event',",
      '  "orcaQuoted": 1,',
      "  ['orcaComputed']: 2,",
      '  orcaMethod() {},',
      "  'orca-method'() {},",
      '  get orcaGetter() { return 1 },',
      "  set 'orca-setter'(_v) {},",
      '  orcaShorthand',
      '}',
      "const a = x.orcaY + x?.orcaY + x['orcaY'] + x?.['orca-key'] + x[`orcaTpl`]",
      'interface Foo {',
      '  orcaY: string',
      "  'orca-key'?: number",
      "  readonly 'orca-ro': boolean",
      '  orcaIfaceMethod(): void',
      '}',
      "type Bar = { orcaY: string; 'orca-key': number }",
      "type Rec = Record<'orca-record-key', string>",
      'class Service {',
      '  orcaProp = 1',
      "  'orca-class-key' = 2",
      '  get orcaClassGetter() { return 1 }',
      "  set 'orca-class-setter'(_v: number) {}",
      '  orcaClassMethod() {}',
      '  constructor(public orcaCtorProp: string) {}',
      '}',
      "const schema = z.object({ orcaY: z.string(), 'orca-key': z.number() })",
      "const strictSchema = z.strictObject({ orcaStrict: z.string(), 'orca-strict': z.number() })",
      "const extSchema = schema.extend({ orcaExt: z.boolean(), 'orca-ext': z.string() })",
      "const pickedSchema = schema.pick({ orcaY: true, 'orca-key': true })",
      "const omittedSchema = schema.omit({ orcaY: true, 'orca-key': true })",
      'const { orcaY } = obj',
      "const { orcaY: alias, 'orca-key': k } = obj",
      "function take({ orcaY, 'orca-param-key': pk }: Bar) { return [orcaY, pk] }",
      "window.dispatchEvent(new Event('orca:bots-changed'))",
      "const ternary = ok ? 'orca-left' : 'orca-right'",
      "const list = ['orca-item']",
      "switch (kind) { case 'orcad_browser': break }"
    ].join('\n')
    const json = [
      '{',
      '  "orcaKey": "Open Orca",',
      '  "orca-nested": {',
      '    "orcaChild": "orca:json-event"',
      '  }',
      '}'
    ].join('\n')
    const doc = [
      'Orca runs locally.',
      '',
      "Inline code `x.orcaY`, `x?.orcaY`, `x['orcaY']`, `{ orcaY: 1 }` stays put.",
      '',
      '```ts',
      "const v = { orcaY: 'Open Orca', 'orca-key': 1, orcaShorthand }",
      "const s = z.object({ orcaY: z.string(), 'orca-key': z.number() })",
      'interface DocIface { orcaY: string }',
      'const { orcaY, orcaZ: alias } = v',
      "const read = v.orcaY + v?.orcaY + v['orcaY']",
      '```',
      '',
      '```json',
      '{ "orcaJsonKey": "Open Orca" }',
      '```'
    ].join('\n')

    const scriptFile = 'src/shared/x/props.ts'
    const jsonFile = 'src/shared/x/props.json'
    const docFile = 'docs/props.md'
    const ctx = treeContext(
      [scriptFile, jsonFile, docFile, FROZEN_FILE],
      new Map([
        [scriptFile, script],
        [jsonFile, json],
        [docFile, doc],
        [FROZEN_FILE, '']
      ])
    )

    const scriptMatches = analyzeFile(scriptFile, script, { ...ctx, fileWords: new Set() })
    const matchIn = (text, matches, needle) => {
      const idx = text.indexOf(needle) + needle.search(/orca|Orca|ORCA/)
      const m = matches.find((x) => x.start <= idx && x.end > idx)
      return m && [m.stage, m.category]
    }

    // String property keys, bracket accesses, and comment property positions are cleanly held as property-key
    expect(matchIn(script, scriptMatches, "'orca-key': 'orca:inner-event'")).toEqual([
      null,
      'property-key'
    ])
    expect(matchIn(script, scriptMatches, '"orcaQuoted": 1')).toEqual([null, 'property-key'])
    expect(matchIn(script, scriptMatches, "['orcaComputed']: 2")).toEqual([null, 'property-key'])
    expect(matchIn(script, scriptMatches, "'orca-method'()")).toEqual([null, 'property-key'])
    expect(matchIn(script, scriptMatches, "set 'orca-setter'")).toEqual([null, 'property-key'])
    expect(matchIn(script, scriptMatches, "x['orcaY']")).toEqual([null, 'property-key'])
    expect(matchIn(script, scriptMatches, "x?.['orca-key']")).toEqual([null, 'property-key'])
    expect(matchIn(script, scriptMatches, 'x[`orcaTpl`]')).toEqual([null, 'property-key'])
    expect(matchIn(script, scriptMatches, "'orca-key'?: number")).toEqual([null, 'property-key'])
    expect(matchIn(script, scriptMatches, "readonly 'orca-ro'")).toEqual([null, 'property-key'])
    expect(matchIn(script, scriptMatches, "Record<'orca-record-key'")).toEqual([
      null,
      'property-key'
    ])
    expect(matchIn(script, scriptMatches, "'orca-class-key' = 2")).toEqual([null, 'property-key'])
    expect(matchIn(script, scriptMatches, "set 'orca-class-setter'")).toEqual([
      null,
      'property-key'
    ])
    expect(matchIn(script, scriptMatches, "z.object({ orcaY: z.string(), 'orca-key'")).toEqual([
      'c3',
      'identifier'
    ])
    expect(matchIn(script, scriptMatches, "'orca-key': z.number()")).toEqual([null, 'property-key'])
    expect(matchIn(script, scriptMatches, "'orca-strict': z.number()")).toEqual([
      null,
      'property-key'
    ])
    expect(matchIn(script, scriptMatches, "'orca-ext': z.string()")).toEqual([null, 'property-key'])
    expect(matchIn(script, scriptMatches, "pick({ orcaY: true, 'orca-key'")).toEqual([
      'c3',
      'identifier'
    ])
    expect(matchIn(script, scriptMatches, "'orca-key': true })")).toEqual([null, 'property-key'])
    expect(matchIn(script, scriptMatches, "'orca-key': k")).toEqual([null, 'property-key'])
    expect(matchIn(script, scriptMatches, "'orca-param-key': pk")).toEqual([null, 'property-key'])
    expect(matchIn(script, scriptMatches, 'x.orcaY,')).toEqual([null, 'property-key'])
    expect(matchIn(script, scriptMatches, 'x?.orcaY,')).toEqual([null, 'property-key'])
    expect(matchIn(script, scriptMatches, "x['orcaY'],")).toEqual([null, 'property-key'])
    expect(matchIn(script, scriptMatches, '{ orcaY: 1 }')).toEqual([null, 'property-key'])
    expect(matchIn(script, scriptMatches, 'const { orcaY } = obj')).toEqual([null, 'property-key'])

    // C4 leaves all property positions untouched while renaming non-property strings
    const afterC4 = applyMatches(script, scriptMatches, 'c4')
    expect(afterC4).toContain("orcaY: 'Open Agent Loft',")
    expect(afterC4).toContain("'orca-key': 'loft:inner-event',")
    expect(afterC4).toContain('"orcaQuoted": 1,')
    expect(afterC4).toContain("['orcaComputed']: 2,")
    expect(afterC4).toContain('orcaMethod() {},')
    expect(afterC4).toContain("'orca-method'() {},")
    expect(afterC4).toContain('get orcaGetter()')
    expect(afterC4).toContain("set 'orca-setter'")
    expect(afterC4).toContain('orcaShorthand')
    expect(afterC4).toContain("x.orcaY + x?.orcaY + x['orcaY'] + x?.['orca-key'] + x[`orcaTpl`]")
    expect(afterC4).toContain('orcaY: string')
    expect(afterC4).toContain("'orca-key'?: number")
    expect(afterC4).toContain("readonly 'orca-ro': boolean")
    expect(afterC4).toContain("Record<'orca-record-key', string>")
    expect(afterC4).toContain('orcaProp = 1')
    expect(afterC4).toContain("'orca-class-key' = 2")
    expect(afterC4).toContain('constructor(public orcaCtorProp: string)')
    expect(afterC4).toContain("z.object({ orcaY: z.string(), 'orca-key': z.number() })")
    expect(afterC4).toContain(
      "z.strictObject({ orcaStrict: z.string(), 'orca-strict': z.number() })"
    )
    expect(afterC4).toContain("schema.extend({ orcaExt: z.boolean(), 'orca-ext': z.string() })")
    expect(afterC4).toContain("schema.pick({ orcaY: true, 'orca-key': true })")
    expect(afterC4).toContain("schema.omit({ orcaY: true, 'orca-key': true })")
    expect(afterC4).toContain('const { orcaY } = obj')
    expect(afterC4).toContain("const { orcaY: alias, 'orca-key': k } = obj")
    expect(afterC4).toContain("function take({ orcaY, 'orca-param-key': pk }: Bar)")
    expect(afterC4).toContain("new Event('loft:bots-changed')")
    expect(afterC4).toContain("ok ? 'loft-left' : 'loft-right'")
    expect(afterC4).toContain("const list = ['loft-item']")
    expect(afterC4).toContain("case 'loftd_browser':")

    // C5 renames prose comments while leaving every code and comment property position untouched
    const afterC5 = applyMatches(script, scriptMatches, 'c5')
    expect(afterC5).toContain('// Agent Loft keeps connections alive.')
    expect(afterC5).toContain(
      "// Read x.orcaY, x?.orcaY, x['orcaY'], { orcaY: 1 }, const { orcaY } = obj"
    )
    expect(afterC5).toContain("orcaY: 'Open Orca',")
    expect(afterC5).toContain("'orca-key': 'orca:inner-event',")

    // JSON: object keys held as property-key, values still renamed in C4
    const jsonMatches = analyzeFile(jsonFile, json, { ...ctx, fileWords: new Set() })
    expect(matchIn(json, jsonMatches, '"orcaKey"')).toEqual([null, 'property-key'])
    expect(matchIn(json, jsonMatches, '"orca-nested"')).toEqual([null, 'property-key'])
    expect(matchIn(json, jsonMatches, '"orcaChild"')).toEqual([null, 'property-key'])
    const jsonAfterC4 = applyMatches(json, jsonMatches, 'c4')
    expect(jsonAfterC4).toContain('"orcaKey": "Open Agent Loft",')
    expect(jsonAfterC4).toContain('"orca-nested": {')
    expect(jsonAfterC4).toContain('"orcaChild": "loft:json-event"')

    // Markdown docs (C5): prose & non-property strings rename, property positions in code stay held
    const docMatches = analyzeFile(docFile, doc, { ...ctx, fileWords: new Set() })
    expect(matchIn(doc, docMatches, 'x.orcaY')).toEqual([null, 'property-key'])
    expect(matchIn(doc, docMatches, 'x?.orcaY')).toEqual([null, 'property-key'])
    expect(matchIn(doc, docMatches, "x['orcaY']")).toEqual([null, 'property-key'])
    expect(matchIn(doc, docMatches, '{ orcaY: 1 }')).toEqual([null, 'property-key'])
    expect(matchIn(doc, docMatches, '"orcaJsonKey"')).toEqual([null, 'property-key'])
    const docAfterC5 = applyMatches(doc, docMatches, 'c5')
    expect(docAfterC5).toContain('Agent Loft runs locally.')
    expect(docAfterC5).toContain(
      "Inline code `x.orcaY`, `x?.orcaY`, `x['orcaY']`, `{ orcaY: 1 }` stays put."
    )
    expect(docAfterC5).toContain(
      "const v = { orcaY: 'Open Agent Loft', 'orca-key': 1, orcaShorthand }"
    )
    expect(docAfterC5).toContain(
      "const s = z.object({ orcaY: z.string(), 'orca-key': z.number() })"
    )
    expect(docAfterC5).toContain('interface DocIface { orcaY: string }')
    expect(docAfterC5).toContain('const { orcaY, orcaZ: alias } = v')
    expect(docAfterC5).toContain("const read = v.orcaY + v?.orcaY + v['orcaY']")
    expect(docAfterC5).toContain('{ "orcaJsonKey": "Open Agent Loft" }')
  })

  it('reads the frozen file, whose export names the rename cannot change', () => {
    const text = readFileSync(path.join(REPO, FROZEN_FILE), 'utf8')
    const exported = [...text.matchAll(/^export const (\w+)/gm)].map((m) => m[1])
    expect(exported.filter((name) => new RegExp(STEM_RE.source).test(name))).toEqual([])
    const values = frozenValuesFrom(text)
    expect(values).toContain('orca.web.ui.v1')
    expect(values).toContain('orca_session_id:')
    expect(values).toContain('orcaTabId')
    expect(values).toContain('persist:orca-browser-v1-')
    // orcaTabId is clipboard text, never an RPC object key in LEGACY_WIRE_PROPERTY_KEYS.
    expect(Object.values(LEGACY_WIRE_PROPERTY_KEYS)).not.toContain('orcaTabId')
    expect(CURRENT_BY_LEGACY_WIRE_KEY.has('orcaTabId')).toBe(false)
  })
})

describe('orca-to-loft C4b property allowlist', () => {
  it('parses plain-text and JSON array allowlists and strictly rejects malformed entries', () => {
    const textAllow = '# Safe keys\n\n  orcaHoverState  \n# Comment\norca-panel-key\norcadStatus\n'
    expect([...parsePropertyAllowlist(textAllow, 'allowlist.txt')]).toEqual([
      'orcaHoverState',
      'orca-panel-key',
      'orcadStatus'
    ])
    expect([
      ...parsePropertyAllowlist(JSON.stringify(['orcaHoverState', 'orca-panel-key']), 'list.json')
    ]).toEqual(['orcaHoverState', 'orca-panel-key'])

    const badCases = [
      ['', 'empty.txt', /empty/],
      ['# only comments\n\n', 'comments.txt', /no property keys/],
      ['[]', 'empty.json', /no property keys/],
      ['{"keys":["orcaY"]}', 'obj.json', /array/],
      ['[not-json', 'bad.json', /invalid JSON/],
      ['[123]', 'num.json', /string/],
      ['[""]', 'blank.json', /empty/],
      ['["  "]', 'ws.json', /empty/],
      ['[" orcaY "]', 'padded.json', /whitespace/],
      ['orcaY -> loftY\n', 'arrow.txt', /invalid/],
      ['orcaY orcaZ\n', 'two.txt', /invalid/],
      ['hoverState\n', 'nostem.txt', /no renameable/],
      ['loftHoverState\n', 'already.txt', /no renameable/],
      ['orcaY\norcaY\n', 'dup.txt', /duplicate/]
    ]
    for (const [input, name, errRe] of badCases) {
      expect(() => parsePropertyAllowlist(input, name)).toThrow(errRe)
    }
  })

  it('renames only exact allowlisted property positions across JS/TS/JSON and is idempotent', () => {
    const script = C4B_SCRIPT_PAIRS.map(([before]) => before).join('\n')
    const expectedScript = C4B_SCRIPT_PAIRS.map(([before, after]) => after ?? before).join('\n')
    const allowlist = parsePropertyAllowlist(JSON.stringify(C4B_ALLOWLIST_KEYS), 'c4b.json')
    const [scriptFile, jsonFile, docFile] = [
      'src/shared/x/c4b.tsx',
      'src/shared/x/c4b.json',
      'docs/c4b.md'
    ]
    const ctx = treeContext(
      [scriptFile, jsonFile, docFile, FROZEN_FILE],
      new Map([
        [scriptFile, script],
        [jsonFile, C4B_JSON],
        [docFile, C4B_DOC],
        [FROZEN_FILE, "export const LEGACY_SETTINGS_KEYS = ['trustedOrcaHooks'] as const\n"]
      ]),
      [],
      { propertyAllowlist: allowlist }
    )
    const matchAt = (text, matches, needle) => {
      const idx = text.indexOf(needle) + needle.search(/orca|Orca|ORCA/)
      const m = matches.find((x) => x.start <= idx && x.end > idx)
      return m && [m.stage, m.category]
    }

    const scriptMatches = analyzeFile(scriptFile, script, { ...ctx, fileWords: new Set() })
    for (const needle of [
      'orcaOther: orcaY',
      'orcaYExtra: 1',
      "'orca-other': 1",
      'x.orcaOther',
      'orcaOtherProp = 2',
      "'orcaOther'>"
    ]) {
      expect(matchAt(script, scriptMatches, needle)).toEqual([null, 'property-key'])
    }
    expect(matchAt(script, scriptMatches, 'settings.trustedOrcaHooks')).toEqual([
      null,
      'persisted-key'
    ])
    expect(matchAt(script, scriptMatches, 'process.env.ORCA_USER_DATA_PATH')).toEqual([null, 'env'])
    expect(matchAt(script, scriptMatches, 'window.orca')).toEqual([null, 'plugin-sdk'])
    expect(matchAt(script, scriptMatches, 'obj.TrustedOrcaApplication')).toEqual([null, 'keep'])

    const afterScript = applyMatches(script, scriptMatches, 'c4b')
    expect(afterScript).toBe(expectedScript)

    // Verify expanded shorthand & destructuring executes with valid JS semantics
    const jsRuntime =
      'const orcaY = 42\nconst built = { orcaY }\nconst { orcaY: renamed } = built\nconst take = ({ orcaY }) => orcaY\nconst withDef = ({ orcaY = 7 }) => orcaY\nreturn [built.loftY, renamed, take(built), withDef({})]'
    const rFile = 'src/shared/x/runtime.js'
    const rCtx = treeContext(
      [rFile, FROZEN_FILE],
      new Map([
        [rFile, jsRuntime],
        [FROZEN_FILE, '']
      ]),
      [],
      { propertyAllowlist: new Set(['orcaY']) }
    )
    const transformedRuntime = applyMatches(
      jsRuntime,
      analyzeFile(rFile, jsRuntime, { ...rCtx, fileWords: new Set() }),
      'c4b'
    )
    expect(new Function(transformedRuntime)()).toEqual([42, 42, 42, 7])

    const jsonMatches = analyzeFile(jsonFile, C4B_JSON, { ...ctx, fileWords: new Set() })
    expect(matchAt(C4B_JSON, jsonMatches, '"orcaOther"')).toEqual([null, 'property-key'])
    const afterJson = applyMatches(C4B_JSON, jsonMatches, 'c4b')
    expect(afterJson).toBe(C4B_EXPECTED_JSON)

    const docMatches = analyzeFile(docFile, C4B_DOC, { ...ctx, fileWords: new Set() })
    expect(docMatches.filter((m) => m.stage === 'c4b')).toEqual([])
    expect(applyMatches(C4B_DOC, docMatches, 'c4b')).toBe(C4B_DOC)

    // Idempotency: second C4b pass finds 0 matches and leaves files unchanged
    expect(
      analyzeFile(scriptFile, afterScript, { ...ctx, fileWords: new Set() }).filter(
        (m) => m.stage === 'c4b'
      )
    ).toEqual([])
    expect(
      analyzeFile(jsonFile, afterJson, { ...ctx, fileWords: new Set() }).filter(
        (m) => m.stage === 'c4b'
      )
    ).toEqual([])
  })

  it('enforces CLI flags, reports matched vs unmatched keys, and applies idempotently in a git repo', () => {
    const tmp = mkdtempSync(path.join(os.tmpdir(), 'orca-c4b-cli-'))
    const logs = []
    const errs = []
    const logSpy = vi.spyOn(console, 'log').mockImplementation((...a) => logs.push(a.join(' ')))
    const errSpy = vi.spyOn(console, 'error').mockImplementation((...a) => errs.push(a.join(' ')))
    try {
      const repo = path.join(tmp, 'repo')
      const gitRun = (args) => execFileSync('git', args, { cwd: repo, stdio: 'pipe' })
      execFileSync('git', ['init', '-q', repo], { stdio: 'pipe' })
      writeFileSync(
        path.join(repo, 'app.ts'),
        '// orcaHoverState in comment\nconst orcaHoverState = true\nexport const state = { orcaHoverState, orcaUntouched: 1 }\nexport const read = state.orcaHoverState\n'
      )
      writeFileSync(path.join(repo, 'data.json'), '{"orcaHoverState": "orcaHoverState"}\n')
      writeFileSync(path.join(repo, 'README.md'), 'Docs `state.orcaHoverState`\n')
      gitRun(['add', '-A'])
      gitRun(['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', 'init'])

      const allowPath = path.join(tmp, 'allowlist.txt')
      writeFileSync(allowPath, '# M7 safe keys\norcaHoverState\norcaNeverMatched\n')
      const badAllowPath = path.join(tmp, 'bad.json')
      writeFileSync(badAllowPath, '{"keys": ["orcaHoverState"]}\n')
      const reportPrefix = path.join(tmp, 'report')

      expect(main(['--help'], repo)).toBe(0)
      expect(logs.join('\n')).toContain('--property-allowlist')
      expect(main(['apply', '--stage', 'c4b'], repo)).toBe(2)
      expect(errs.at(-1)).toContain('--property-allowlist')
      expect(main(['apply', '--stage', 'c4', '--property-allowlist', allowPath], repo)).toBe(2)
      expect(errs.at(-1)).toContain('only supported with report or apply --stage c4b')
      expect(main(['report', '--property-allowlist', path.join(tmp, 'missing.txt')], repo)).toBe(2)
      expect(errs.at(-1)).toContain('Cannot read --property-allowlist')
      expect(main(['report', '--property-allowlist', badAllowPath], repo)).toBe(2)
      expect(errs.at(-1)).toContain('JSON allowlist must be an array')

      logs.length = 0
      expect(main(['report', '--property-allowlist', allowPath, '--out', reportPrefix], repo)).toBe(
        0
      )
      const outLog = logs.join('\n')
      expect(outLog).toContain('c4b: 3 matches in 2 files (1/2 allowlist keys matched)')
      expect(outLog).toContain('orcaHoverState → loftHoverState: 3 matches in 2 files')
      expect(outLog).toContain('orcaNeverMatched')
      const reportJson = JSON.parse(readFileSync(`${reportPrefix}.json`, 'utf8'))
      expect(reportJson.stages.c4b).toMatchObject({ matches: 3, files: 2 })
      expect(reportJson.propertyAllowlist).toEqual({
        totalKeys: 2,
        matchedKeys: [{ key: 'orcaHoverState', to: 'loftHoverState', matches: 3, files: 2 }],
        unmatchedKeys: ['orcaNeverMatched']
      })
      expect(readFileSync(`${reportPrefix}.md`, 'utf8')).toContain(
        '| `orcaHoverState` | `loftHoverState` | 3 | 2 |'
      )
      expect(readFileSync(path.join(repo, 'app.ts'), 'utf8')).toContain('state.orcaHoverState')

      logs.length = 0
      expect(main(['apply', '--stage', 'c4b', '--property-allowlist', allowPath], repo)).toBe(0)
      expect(logs.at(-1)).toBe('c4b: 2 files changed')
      expect(readFileSync(path.join(repo, 'app.ts'), 'utf8')).toBe(
        '// orcaHoverState in comment\nconst orcaHoverState = true\nexport const state = { loftHoverState: orcaHoverState, orcaUntouched: 1 }\nexport const read = state.loftHoverState\n'
      )
      expect(readFileSync(path.join(repo, 'data.json'), 'utf8')).toBe(
        '{"loftHoverState": "orcaHoverState"}\n'
      )
      expect(readFileSync(path.join(repo, 'README.md'), 'utf8')).toBe(
        'Docs `state.orcaHoverState`\n'
      )

      gitRun(['add', '-A'])
      gitRun(['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', 'c4b'])
      logs.length = 0
      expect(main(['apply', '--stage', 'c4b', '--property-allowlist', allowPath], repo)).toBe(0)
      expect(logs.at(-1)).toBe('c4b: 0 files changed')
    } finally {
      logSpy.mockRestore()
      errSpy.mockRestore()
      rmSync(tmp, { recursive: true, force: true })
    }
  })
})
