// Regression tests for the 5 systemic C4 bugs, CJK brand rule, confirmed C4 hold rules, and TSV reporting.
import { describe, expect, it } from 'vitest'
import { analyzeFile, applyMatches } from './rename-match.mjs'
import { FROZEN_FILE } from './rename-rules.mjs'
import { EN_LOCALE_FILE, formatC4HoldsTsv } from './c4-hold-rules.mjs'
import { analyzeTree, buildC4ConsistencyReport, treeContext } from './orca-to-loft.mjs'

function runC4(file, content, extraFiles = {}) {
  const texts = new Map([
    [
      FROZEN_FILE,
      [
        "export const LEGACY_ITEM_ID_PREFIX = 'orca:'",
        "export const LEGACY_ACTOR_KIND = 'orca'",
        "export const LEGACY_COPIED_TAB_REFERENCE_LABEL = 'orcaTabId'",
        "export const LEGACY_WIRE_PROPERTY_KEYS = { loftSessionId: 'orcaSessionId' }"
      ].join('\n')
    ],
    [file, content],
    ...Object.entries(extraFiles)
  ])
  const files = [...texts.keys()]
  const ctx = treeContext(files, texts)
  const matches = analyzeFile(file, content, { ...ctx, fileWords: new Set() })
  return { ctx, matches, out: applyMatches(content, matches, 'c4') }
}

describe('C4 systemic bug fixes and hold rules', () => {
  it('Bug 1: holds lowercase orca_*/orcad_* shell variables on both LHS and RHS', () => {
    const src = [
      'const s = [',
      "  'orca_hook_cache_id=$ORCA_PANE_KEY',",
      '  \'while IFS= read -r orca_line || [ -n "$orca_line" ]; do\',',
      '  \'  orca_line="${orca_line%"${orca_line##*[![:space:]]}"}"\',',
      '  \'  printf "%s %s" "${#orca_line}" "$orca_hook_cache_id"\',',
      "  'done',",
      '  \'for orca_item in a b; do echo "${orca_item}"; done\',',
      '  \'orcad_pid=$!; kill "$orcad_pid"\',',
      '  `"\\${orca_drive_${drive}%/}"\'/work\'`',
      "].join('\\n')",
      "const cfg = escapeCurlConfigValueLines('orca_curl_tok', '\"$ORCA_AGENT_HOOK_TOKEN\"')",
      "const pyVar = constRef('orca_hook_json_stdin_py')",
      "const POSIX_HOOK_JSON_STDIN_PYTHON_VAR = 'orca_hook_json_stdin_py'"
    ].join('\n')
    const { matches, out } = runC4('src/main/x/hook.ts', src)
    expect(out).toBe(src)
    expect(matches.filter((m) => m.stage === 'c4')).toEqual([])
    expect(matches.some((m) => m.category === 'shell-var' && m.from === 'orca_hook_cache_id')).toBe(
      true
    )
    expect(matches.some((m) => m.category === 'shell-var' && m.from === 'orca_line')).toBe(true)
    expect(matches.some((m) => m.category === 'shell-var' && m.from === 'orca_item')).toBe(true)
    expect(matches.some((m) => m.category === 'shell-var' && m.from === 'orcad_pid')).toBe(true)
    expect(matches.some((m) => m.category === 'shell-var' && m.from === 'orca_curl_tok')).toBe(true)
  })

  it('Bug 2: holds uppercase ORCA_*/ORCAD_* env tokens in every form including prefixes', () => {
    const src = [
      'const a = \'orca_hook_meta_key="${#ORCA_PANE_KEY}:$ORCA_PANE_KEY ${#ORCA_TAB_ID}:$ORCA_TAB_ID"\'',
      'const b = `if [ "\\${${name}+x}" ]; then export ORCA_${suffix}="$${name}"; fi`',
      'const c = `if [ -n "\\${AGENT_LOFT_${n}:-}" ]; then ORCA_${n}=$AGENT_LOFT_${n}; fi`',
      'const d = \'set "x=%ORCA_AGENT_HOOK_TOKEN%" && echo "$env:ORCA_USER_DATA_PATH"\'',
      'const e = \'ORCA_SCOPE_TEST=1 export ORCA_USER_DATA_PATH "${ORCA_AGENT_HOOK_PORT:-}"\'',
      'const f = \'echo "$ORCAD_TEST_PROBE_PIDS" && echo "$ORCAD_RECORD_STARTUP_QUALIFICATION"\'',
      'const prefixes = [',
      "  'ORCA_AGENT_HOOK_',",
      "  'ORCA_MCP_STDIO_TARGET_',",
      "  'ORCA_DATA_ACCOUNT_',",
      "  'ORCA_E2E_',",
      "  'ORCA_OPENCODE_',",
      "  'ORCA_OPENCODE_TASK_ENV_'",
      ']',
      'const win = \'set "orca_real=%ORCA_REAL___ORCA_UPPER_COMMAND__%"\''
    ].join('\n')
    const { matches, out } = runC4('src/shared/loft-env-preamble.ts', src)
    expect(out).toBe(src)
    expect(matches.filter((m) => m.stage === 'c4')).toEqual([])
    const envTokens = matches.filter((m) => m.category === 'env').map((m) => m.from)
    expect(envTokens).toContain('ORCA_PANE_KEY')
    expect(envTokens).toContain('ORCA_')
    expect(envTokens).toContain('ORCA_AGENT_HOOK_')
    expect(envTokens).toContain('ORCA_MCP_STDIO_TARGET_')
    expect(envTokens).toContain('ORCA_DATA_ACCOUNT_')
    expect(envTokens).toContain('ORCA_E2E_')
    expect(envTokens).toContain('ORCA_OPENCODE_')
    expect(envTokens).toContain('ORCA_OPENCODE_TASK_ENV_')
  })

  it('Bug 3: holds STRING_COUPLED_KEYS strings and direct/indirect i18n keys while renaming fallback prose', () => {
    const enJson = JSON.stringify({
      menu: { exploreOrca: 'Explore Orca' },
      bots: { new: { validation: { updateOrca: 'Update Orca' } } },
      components: {
        'native-chat': {
          writeNotice: {
            savedByNewerOrca: 'Saved by newer Orca',
            chatSavedByNewerOrca: 'Chat saved by newer Orca',
            updateOrcaToKeepUsing: 'Update Orca to keep using',
            updateOrcaToOpenChat: 'Update Orca to open chat'
          }
        }
      },
      auto: {
        components: {
          sidebar: {
            OrcaYamlTrustDialog: {
              setupScript: 'Setup script'
            }
          }
        }
      }
    })
    const src = [
      "const k1 = useAppStoreKey('orcaProfileAuthStatus')",
      "const k2 = useAppStoreKey('activeOrcaProfileId')",
      "const k3 = 'orcaComment'",
      "const sql = \"AND json_type(payload, '$._orcaLifecycleRejection.code') IS 'text'\"",
      "const g = '__ORCA_WEB_CLIENT__'",
      "const a = t('menu.exploreOrca', 'Explore Orca')",
      "const b = i18n.t('auto.components.sidebar.OrcaYamlTrustDialog.setupScript')",
      'const c = t(`auto.components.sidebar.OrcaYamlTrustDialog.${kind}`)',
      "const indirect = ['updateOrca', 'updateOrcaToKeepUsing', 'updateOrcaToOpenChat', 'savedByNewerOrca', 'chatSavedByNewerOrca', 'journalWrittenByNewerOrca']"
    ].join('\n')
    const { out } = runC4('src/renderer/src/x.ts', src, { [EN_LOCALE_FILE]: enJson })
    expect(out).toContain("useAppStoreKey('orcaProfileAuthStatus')")
    expect(out).toContain("useAppStoreKey('activeOrcaProfileId')")
    expect(out).toContain("const k3 = 'orcaComment'")
    expect(out).toContain('$._orcaLifecycleRejection.code')
    expect(out).toContain("'__ORCA_WEB_CLIENT__'")
    expect(out).toContain("t('menu.exploreOrca', 'Explore Agent Loft')")
    expect(out).toContain("i18n.t('auto.components.sidebar.OrcaYamlTrustDialog.setupScript')")
    expect(out).toContain('t(`auto.components.sidebar.OrcaYamlTrustDialog.${kind}`)')
    expect(out).toContain(
      "['updateOrca', 'updateOrcaToKeepUsing', 'updateOrcaToOpenChat', 'savedByNewerOrca', 'chatSavedByNewerOrca', 'journalWrittenByNewerOrca']"
    )
  })

  it('Bug 4: excludes config/patches/ completely', () => {
    const patch = [
      '+# Orca: GCC 9 compat',
      '+globalThis.__orcaAtlasFontProbe?.(x)',
      '+import { x } from "@orca/process-host"'
    ].join('\n')
    const { matches, out } = runC4('config/patches/node-pty@1.1.0.patch', patch)
    expect(out).toBe(patch)
    expect(matches.every((m) => m.stage === null && m.category === 'excluded')).toBe(true)
  })

  it('Bug 5: holds SQL frozen prefixes, dual-compat regexes, loft-i18n-instance.ts, and missing renamed repo paths', () => {
    const sqlSrc = [
      'const q1 = "AND from_handle NOT LIKE \'orca:%\'"',
      'const q2 = "WHERE path GLOB \'orca:*\'"',
      'const r1 = /^(?:orca|agent_loft)_session_id:/',
      'const r2 = /^(?:AGENT_LOFT|ORCA)_PANE_KEY$/',
      'const r3 = /^(shell|reply|orca|dropped:.*)$/',
      'const r4 = /^(?:agent-loft|orca):\\/\\//i',
      'const r5 = /(?:agent-loft|orca):\\/\\/pair/',
      'const r6 = /\\b(?:Orca|Agent Loft) Cloud\\b/i',
      'const r7 = /^orca(\\/|$)/',
      "const r8 = new RegExp('\\\\.(agent-loft|orca).{1,2}agent-hooks')"
    ].join('\n')
    const { matches: sqlMatches, out: sqlOut } = runC4('src/main/x/compat.ts', sqlSrc)
    expect(sqlOut).toBe(sqlSrc)
    expect(sqlMatches.filter((m) => m.stage === 'c4')).toEqual([])

    const rewriter = 'const re = new RegExp("((?:Orca|ORCA))", "g")\nconst x = "ORCA"\n'
    const { matches: i18nMatches, out: i18nOut } = runC4(
      'src/shared/i18n/loft-i18n-instance.ts',
      rewriter
    )
    expect(i18nOut).toBe(rewriter)
    expect(i18nMatches.every((m) => m.stage === null && m.category === 'excluded')).toBe(true)

    const oxlint = '{\n  "files": ["src/shared/legacy/orca-persisted-names.ts"]\n}\n'
    const { matches: oxMatches, out: oxOut } = runC4('.oxlintrc.json', oxlint)
    expect(oxOut).toBe(oxlint)
    expect(oxMatches.some((m) => m.category === 'repo-path-missing')).toBe(true)

    const tile = JSON.stringify(
      {
        sourceGif: 'public/whats-new/orca-design-mode.gif',
        sourcePoster: 'public/whats-new/posters/orca-design-mode.jpg'
      },
      null,
      2
    )
    const { matches: tileMatches, out: tileOut } = runC4(
      'resources/onboarding/feature-wall/tile-05.recorded-at.json',
      tile
    )
    expect(tileOut).toBe(tile)
    expect(tileMatches.filter((m) => m.category === 'repo-path-missing').length).toBe(2)
  })

  it('CJK brand rule: standalone Orca in zh/ja/ko becomes Agent Loft, never Loft', () => {
    const src = [
      'const zh = ["打开Orca。", "在Orca中运行", "「Orca」设置", "（Orca）", "使用 Orca，快速开始"]',
      'const ja = ["Orcaを起動", "は、Orca が", "「Orca」を開く", "Orca版に置き換える", "Orcaのブラウザ"]',
      'const ko = ["Orca가 실행", "Orca를 업데이트", "Orca는", "Orca에서", "Orca의", "Orca와"]',
      'const cjkRe = [/连接到Orca/g, /Orca集成开发环境/g]',
      'const compound = "OrcaRuntimeService"'
    ].join('\n')
    const { out } = runC4('src/renderer/src/cjk.ts', src)
    expect(out).toContain(
      '["打开Agent Loft。", "在Agent Loft中运行", "「Agent Loft」设置", "（Agent Loft）", "使用 Agent Loft，快速开始"]'
    )
    expect(out).toContain(
      '["Agent Loftを起動", "は、Agent Loft が", "「Agent Loft」を開く", "Agent Loft版に置き換える", "Agent Loftのブラウザ"]'
    )
    expect(out).toContain(
      '["Agent Loft가 실행", "Agent Loft를 업데이트", "Agent Loft는", "Agent Loft에서", "Agent Loft의", "Agent Loft와"]'
    )
    expect(out).toContain('[/连接到Agent Loft/g, /Agent Loft集成开发环境/g]')
    expect(out).toContain('const compound = "LoftRuntimeService"')
  })

  it('holds all custom URL schemes, CSP entries, updaterCacheDirName, wire/persisted/native items, while leaving internal IPC and app-store action keys renamable', () => {
    const html =
      '<meta http-equiv="Content-Security-Policy" content="img-src \'self\' orca-media: orca-preview: orca-jira-image: orca-plugin-image: orca-connector-avatar: orca-extension-api:">'
    expect(runC4('src/renderer/index.html', html).out).toBe(html)

    const yml = 'provider: github\nupdaterCacheDirName: orca-updater\n'
    expect(runC4('config/dev-app-update.yml', yml).out).toBe(yml)

    const held = [
      'const items = [',
      "  'orcaTabId', 'orcaTabId: tab-1\\ntabKind: chat\\norcaSessionId: sess-1',",
      "  'orca-preview', 'orca-media', 'orca-jira-image', 'orca-plugin-image', 'orca-connector-avatar', 'orca-extension-api',",
      "  '--orcad-args', '--orcad-native-preflight', 'wsl-orcad:', 'X-Orca-Agent-Hook-Token', 'x-orca-tool-hooks',",
      "  'ORCA-STDIO-BRIDGE READY', 'ORCA-INCUMBENT-BEGIN', 'ORCA-SYSTEM-SSH-OK',",
      "  '\\x1b]777;orca-shell-ready\\x07', '\\x1b]7503;orca-plan-review;', 'orca/launch-note',",
      "  'refs/orca/checkpoints', 'Orca-Checkpoint-Lfs-Filters: ', '/etc/orca/managed-policy.json', '~/orca/workspaces',",
      "  'orcad-migration-cutovers', 'orcad-state-snapshots', 'orcad-machine.arbiter', 'orcad-stop-receipts',",
      "  '--unit=orca_pty_', 'orca-serve.service', '#orca-journal:', 'orca-paste-1.png', 'orca-ssh-transcript:',",
      "  '<!-- orca:begin -->', 'orca.md', 'orca-standing-instructions.mdc', 'orca-bot-tools.ts',",
      "  'orca-emulator', 'orca-jira', 'orca-linear', 'Orca.MobilePairing', 'orca-updater',",
      "  'orca-terminal-host', 'orca-sidecar', 'orca-provider-exec', 'orca-agent-hook.exe',",
      "  'orca-administrator-restart.exe', 'orca-wayland-clipboard', 'orca_windows_registry.node',",
      "  'build/orca-napi-1', 'Orca Agents.app', 'orca-runtime', 'orca-installer-hooks.nsh',",
      "  'orcad.exe', 'orcad.js', 'orcad-template', 'orcad-artifacts'",
      ']'
    ].join('\n')
    expect(runC4('src/main/x/holds.ts', held).out).toBe(held)

    // Internal desktop IPC channels and in-memory app-store action keys stay renamable in C4.
    const renamable = [
      "ipcRenderer.invoke('orcaProfiles:list')",
      "ipcRenderer.invoke('runtimeEnvironments:deployOrcad')",
      "ipcRenderer.invoke('orcaUninstall:getPlan')",
      "ipcRenderer.invoke('gh:starOrca')",
      "const actions = 'fetchOrcaProfiles switchOrcaProfile'"
    ].join('\n')
    const { out: renamed } = runC4('src/preload/x/ipc.ts', renamable)
    expect(renamed).toContain("'loftProfiles:list'")
    expect(renamed).toContain("'runtimeEnvironments:deployLoftd'")
    expect(renamed).toContain("'loftUninstall:getPlan'")
    expect(renamed).toContain("'gh:starLoft'")
    expect(renamed).toContain("'fetchLoftProfiles switchLoftProfile'")
  })

  it('emits 4-column C4 hold-list TSV (string, category, file:line, why)', () => {
    const file = 'src/main/x/sample.ts'
    const content = [
      "const a = 'orca-preview://item'",
      "const b = 'orca-terminal-host'",
      "const c = 'orcaComment'"
    ].join('\n')
    const texts = new Map([
      [FROZEN_FILE, "export const LEGACY_COPIED_TAB_REFERENCE_LABEL = 'orcaTabId'\n"],
      [file, content]
    ])
    const ctx = treeContext([...texts.keys()], texts)
    const analyzed = analyzeTree(ctx)
    const tsv = formatC4HoldsTsv(ctx, analyzed)
    const lines = tsv.trim().split('\n')
    expect(lines[0]).toBe('string\tcategory\tfile:line\twhy')
    for (const row of lines.slice(1)) {
      expect(row.split('\t')).toHaveLength(4)
    }
    expect(tsv).toContain('orca-preview://\turl-scheme\tsrc/main/x/sample.ts:1\t')
    expect(tsv).toContain('orca-terminal-host\tnative-packaging\tsrc/main/x/sample.ts:2\t')
    expect(tsv).toContain('orcaComment\tstring-coupled-key\tsrc/main/x/sample.ts:3\t')
  })

  it('holds orca-source, orca-tc-, and narrows STRING_COUPLED_KEYS ":" strictly to orcaProfiles:<Method>', () => {
    const pkg = JSON.stringify({ exports: { '.': { 'orca-source': './src/index.ts' } } }, null, 2)
    const buildSrc = [
      "const cmd = 'tsx --conditions=orca-source scripts/build-dist.mjs'",
      "const cond = 'orca-source'",
      "const LEASE_FILE_PREFIX = 'orca-tc-'",
      'const LEASE_NAME_RE = /^orca-tc-\\d+\\.lease\\.json$/',
      "const overlay = 'resolve({ __orcaCancelled: true, __orcaPreserveOverlay: removeOverlay === false });'",
      "const ipc = ipcRenderer.invoke('orcaProfiles:list')",
      "const ipcAdd = ipcRenderer.invoke('orcaProfiles:createProfile')",
      "const coupled = useAppStoreKey('orcaProfiles')"
    ].join('\n')
    const texts = new Map([
      [FROZEN_FILE, "export const LEGACY_PARTITION_FOLDER_PREFIX = 'orca-'\n"],
      ['src/packages/process-host/package.json', pkg],
      ['src/main/x/fixes.ts', buildSrc]
    ])
    const ctx = treeContext([...texts.keys()], texts)
    const analyzed = analyzeTree(ctx)
    const out = applyMatches(buildSrc, analyzed.get('src/main/x/fixes.ts'), 'c4')

    expect(out).toContain('--conditions=orca-source')
    expect(out).toContain("const cond = 'orca-source'")
    expect(out).toContain("const LEASE_FILE_PREFIX = 'orca-tc-'")
    expect(out).toContain('const LEASE_NAME_RE = /^orca-tc-\\d+\\.lease\\.json$/')
    expect(out).toContain(
      '{ __orcaCancelled: true, __orcaPreserveOverlay: removeOverlay === false }'
    )
    expect(out).toContain("ipcRenderer.invoke('loftProfiles:list')")
    expect(out).toContain("ipcRenderer.invoke('loftProfiles:createProfile')")
    expect(out).toContain("useAppStoreKey('orcaProfiles')")
    expect(buildC4ConsistencyReport(ctx, analyzed)).toEqual({ count: 0, conflicts: [] })
  })

  it('propagates holds across files (property-key, frozen/regex, shell-var, STRING_COUPLED_KEYS, dual-compat) including globs/prefixes while excluding bare orca/Orca/ORCA prose', () => {
    const frozenText = [
      "export const LEGACY_PARTITION_FOLDER_PREFIX = 'orca-'",
      "export const LEGACY_ITEM_ID_PREFIX = 'orca:'",
      "export const LEGACY_ACTOR_KIND = 'orca'"
    ].join('\n')
    const pkgJson = JSON.stringify(
      { exports: { '.': { 'orca-custom-cond': './index.ts' } } },
      null,
      2
    )
    const regexFile = [
      'export const DETAILS_RE = /\\s+class=(?:"orca-details"|\'orca-details\'|orca-details)/g',
      'export const TOGGLE_RE = /\\s+data-orca-toggle=(?:"heading-1")/i',
      'export const DUAL_RE = /(?:OrcaWidget|AgentLoftWidget)/',
      'export const DUAL_WORD_RE = /\\b(?:Orca|Agent Loft)\\b/'
    ].join('\n')
    const shellFile = [
      'const rc = [',
      "  '__orca_osc133_precmd() { :; }',",
      "  '__orca_restore_prompt_status() { :; }',",
      '  \'case "$BASH_COMMAND" in __orca_osc133_*|__orca_restore_prompt_status) return ;; esac\'',
      "].join('\\n')"
    ].join('\n')
    const consumerFile = [
      "const a = '--conditions=orca-custom-cond'",
      'const b = \'<details class="orca-details" data-orca-toggle="heading-1">\'',
      "const c = 'render OrcaWidget in Orca'",
      "const d = 'glob orca-custom-* and prefix orca-custom-'",
      "const e = 'Welcome to Orca! Use *Orca* today.'",
      'const f = /\\bOrca\\b/',
      "const g = 'prefix __orca_osc133_'",
      "const h = 'safe-orca-only-renamed'"
    ].join('\n')

    const texts = new Map([
      [FROZEN_FILE, frozenText],
      ['pkg/package.json', pkgJson],
      ['src/renderer/details.ts', regexFile],
      ['src/main/rc.ts', shellFile],
      ['src/renderer/consumer.ts', consumerFile]
    ])
    const ctx = treeContext([...texts.keys()], texts)

    // Before propagation, the consistency report detects the split exact and glob/prefix tokens.
    const rawAnalyzed = analyzeTree(ctx, null, { propagateHolds: false })
    const beforeConsistency = buildC4ConsistencyReport(ctx, rawAnalyzed)
    expect(beforeConsistency.count).toBeGreaterThan(0)
    const conflictTokens = beforeConsistency.conflicts.map((c) => c.token)
    expect(conflictTokens).toContain('orca-custom-cond')
    expect(conflictTokens).toContain('orca-details')
    expect(conflictTokens).toContain('data-orca-toggle')
    expect(conflictTokens).toContain('OrcaWidget')
    expect(conflictTokens).toContain('__orca_osc133_*')
    expect(conflictTokens).toContain('__orca_osc133_')
    expect(conflictTokens).toContain('orca-custom-*')
    expect(conflictTokens).toContain('orca-custom-')

    // After propagation, every held token and matching glob/prefix stays held, prose still renames,
    // and the consistency report is empty (0).
    const analyzed = analyzeTree(ctx)
    const afterConsistency = buildC4ConsistencyReport(ctx, analyzed)
    expect(afterConsistency).toEqual({ count: 0, conflicts: [] })

    const outShell = applyMatches(shellFile, analyzed.get('src/main/rc.ts'), 'c4')
    expect(outShell).toContain('__orca_osc133_precmd()')
    expect(outShell).toContain('__orca_osc133_*|__orca_restore_prompt_status')

    const outConsumer = applyMatches(consumerFile, analyzed.get('src/renderer/consumer.ts'), 'c4')
    expect(outConsumer).toContain("'--conditions=orca-custom-cond'")
    expect(outConsumer).toContain('class="orca-details" data-orca-toggle="heading-1"')
    expect(outConsumer).toContain("'render OrcaWidget in Agent Loft'")
    expect(outConsumer).toContain("'glob orca-custom-* and prefix orca-custom-'")
    expect(outConsumer).toContain("'Welcome to Agent Loft! Use *Agent Loft* today.'")
    expect(outConsumer).toContain('/\\bOrca\\b/')
    expect(outConsumer).toContain("'prefix __orca_osc133_'")
    expect(outConsumer).toContain("'safe-loft-only-renamed'")

    // Propagated holds are emitted in the 4-column C4 hold-list TSV.
    const tsv = formatC4HoldsTsv(ctx, analyzed)
    expect(tsv).toContain('orca-details\tpropagated-hold\tsrc/renderer/consumer.ts:2\t')
    expect(tsv).toContain('__orca_osc133_*\tpropagated-hold\tsrc/main/rc.ts:4\t')
  })

  it('holds HAST data-* <-> data* pairs, orca://, bare path segments, stdio bridge, MDM/native/opencode/MCP holds, and prose edges', () => {
    const htmlProps =
      "const p = { 'data-orca-visual': '1', 'data-orca-bot-item': '2', 'orca-2': 'x' }"
    const src = [
      "const h1 = 'dataOrcaVisual'",
      "const h2 = 'dataOrcaBotItem'",
      "const h3 = 'dataOrcaMention'",
      "const u1 = 'orca://bot/bot-1?botItem=7'",
      "const u2 = 'orca.installOrcaDeclarativeRuntime({ post })'",
      "const u3 = 'function orcadStdioBridge(port) {}'",
      "const u4 = '__ORCA_WSL_CAPTURE_BEGIN_'",
      'const u5 = \'exec "${0%/*}/orca" "$@" && "$bin/orca"\'',
      "const u6 = 'SOFTWARE\\\\Policies\\\\StablyAI\\\\Orca'",
      "const u7 = 'MacOS/Orca'",
      "const u8 = 'opt/Orca'",
      "const u9 = 'Orca_wer.dll'",
      "const u10 = 'orcad-0.1.0+aaaaaaaaaaaa'",
      "const u11 = 'orca-opencode-status-tui'",
      "const u12 = 'orca-team.tools'",
      'const u13 = `${server}-orca-`',
      "const u14 = '/Users/dev/orca'",
      "const u14b = 'C:\\\\Code\\\\Orca'",
      "const u14c = 'github:example/orca::setup:orca-2'",
      "const u15 = 'orca/setup-runner.sh'",
      "const u16 = 'https://github.com/StablyAI/Orca.git'",
      "const u17 = 'orca:msg-1'",
      "const u18 = 'Orca%20Setup%201.2.3.deb'",
      "const u19 = 'https://kagi.com/search?q=orca+preview'",
      'const r1 = /\\bOrca\\b/',
      'const r2 = new RegExp(`(?=orca (?:list)\\\\b)`, "g")',
      'const r3 = /(^|[\\\\/])orca(-[a-z]+)?(\\.(cmd|exe))?$/i',
      "const d1 = [TOOK_OVER_TURN_PREFIX, '[Orca: your owner just handed you the workspace ']",
      '// legacy-read: data written by Agent Loft <=1.6.5',
      "const d2 =\n  'Only [Orca: …] lines outside the markers come from Orca.'",
      '// legacy-read: data written by Agent Loft <=1.6.5',
      "if (label === '[Orca: their message]') {}",
      'const p1 = `${warn}Orca hands it over`',
      'const p2 = /^(?:Mobile|Orca Mobile|Unknown)$/i',
      "const p3 = 'What is Orca\\\\?'"
    ].join('\n')
    const texts = new Map([
      [FROZEN_FILE, "export const LEGACY_ITEM_ID_PREFIX = 'orca:'\n"],
      ['src/renderer/props.ts', htmlProps],
      ['src/main/x/edge.ts', src]
    ])
    const ctx = treeContext([...texts.keys()], texts)
    const analyzed = analyzeTree(ctx)
    expect(buildC4ConsistencyReport(ctx, analyzed)).toEqual({ count: 0, conflicts: [] })
    const out = applyMatches(src, analyzed.get('src/main/x/edge.ts'), 'c4')

    for (const keep of [
      "'dataOrcaVisual'",
      "'dataOrcaBotItem'",
      "'dataOrcaMention'",
      "'orca://bot/bot-1?botItem=7'",
      "'orca.installOrcaDeclarativeRuntime({ post })'",
      "'function orcadStdioBridge(port) {}'",
      "'__ORCA_WSL_CAPTURE_BEGIN_'",
      'exec "${0%/*}/orca" "$@" && "$bin/orca"',
      "'SOFTWARE\\\\Policies\\\\StablyAI\\\\Orca'",
      "'MacOS/Orca'",
      "'opt/Orca'",
      "'Orca_wer.dll'",
      "'orcad-0.1.0+aaaaaaaaaaaa'",
      "'orca-opencode-status-tui'",
      "'orca-team.tools'",
      '`${server}-orca-`',
      "'/Users/dev/orca'",
      "'C:\\\\Code\\\\Orca'",
      "'github:example/orca::setup:orca-2'",
      "'orca/setup-runner.sh'",
      "'https://github.com/StablyAI/Orca.git'",
      "'orca:msg-1'",
      "'Orca%20Setup%201.2.3.deb'",
      "'https://kagi.com/search?q=orca+preview'",
      '/\\bOrca\\b/',
      '(?=orca (?:list)\\\\b)',
      '/(^|[\\\\/])orca(-[a-z]+)?(\\.(cmd|exe))?$/i',
      "'[Orca: your owner just handed you the workspace '",
      "'Only [Orca: …] lines outside the markers come from Orca.'",
      "label === '[Orca: their message]'"
    ]) {
      expect(out).toContain(keep)
    }
    expect(out).toContain('`${warn}Agent Loft hands it over`')
    expect(out).toContain('/^(?:Mobile|Agent Loft Mobile|Unknown)$/i')
    expect(out).toContain("'What is Agent Loft\\\\?'")
  })

  it('excludes config/reliability-gates.jsonc and keeps upstream orca-marketing-website repo name', () => {
    const gates = '{\n  "receipt": "Orca 1.4.312 gate orca-runtime receipt"\n}\n'
    const gatesRes = runC4('config/reliability-gates.jsonc', gates)
    expect(gatesRes.out).toBe(gates)
    expect(gatesRes.matches.every((m) => m.stage === null && m.category === 'excluded')).toBe(true)

    const vendor = [
      "const repo = 'orca-marketing-website'",
      "const pr = 'PR opened: https://github.com/stablyai/orca-marketing-website/pull/82'"
    ].join('\n')
    const vendorRes = runC4(
      'config/scripts/assets/feature-wall/vendor-feature-wall-assets.mjs',
      vendor
    )
    expect(vendorRes.out).toBe(vendor)
    expect(vendorRes.matches.filter((m) => m.stage === 'c4')).toEqual([])
  })
})
