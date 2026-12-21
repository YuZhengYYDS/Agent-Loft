// Naming table for the Orca → Agent Loft rename (1.8.0): stem rule, keep-list, exclusions, path map.
// Pure functions; matching lives in rename-match.mjs, the CLI in orca-to-loft.mjs.
import path from 'node:path'
import { segmentScript } from './js-segments.mjs'

export const STAGES = ['c1', 'c2', 'c3', 'c4', 'c5']
export const ALLOWLIST_STAGE = 'c4b'
export const STAGE_TITLES = {
  c1: 'C1 workspace packages (@orca/* → @agent-loft/*)',
  c2: 'C2 file and directory names, import paths and repo path references',
  c3: 'C3 code identifiers',
  c4: 'C4 strings that are not persisted (DOM events, internal IPC channels, CSS classes, prose)',
  c4b: 'C4b allowlisted property keys (in-memory property positions only)',
  c5: 'C5 comments and documentation'
}

// Case-sensitive, word/camel-case boundary: `errorCategory`, `optionsOrCallback`, `ancestorCache` never match.
export const STEM_RE =
  /(?<![A-Za-z])orca(d?)(?![a-z])|Orca(d?)(?![a-z])|(?<![A-Za-z])ORCA(D?)(?![A-Z])/g

export function renameStem(word) {
  return {
    orca: 'loft',
    orcad: 'loftd',
    Orca: 'Loft',
    Orcad: 'Loftd',
    ORCA: 'LOFT',
    ORCAD: 'LOFTD'
  }[word]
}

/** Applies the stem rule to every match in `text` (identifiers, path segments). */
export function renameTokens(text) {
  return text.replace(STEM_RE, (m) => renameStem(m))
}

// Never renamed anywhere: pinned native helpers, upstream names and links, attribution, unrelated programs.
export const KEEP_PATTERNS = [
  /\bORCA_COMPUTER_USE_(?:SCK_SCREENSHOTS|SELF_RESPONSIBLE)\b/g,
  /\bTrustedOrcaApplication\b/g,
  /(?:https?:\\?\/\\?\/)?(?:github\.com\\?\/|raw\.githubusercontent\.com\\?\/)?[Ss]tably[Aa][Ii]\\?\/[Oo]rca(?:-[\w-]+)?(?![\w-])[\w./#?=&%\\-]*/g,
  /\bstablyai\.orca[\w.-]*/g,
  /\/usr\/bin\/orca\b/g,
  /\borca-ide\b/g,
  /\borca-marketing-website\b/g,
  /GNOME(?:'s)? Orca|Orca screen ?reader|\bOrca\b(?= \(the GNOME)/g,
  /\bOrca[- ]v?\d+\.\d+[\w.-]*/g,
  /\bOrca(?: Helper(?: \([A-Za-z]+\))?)?\.(?:app|exe)\b/g,
  /\bOrca Helper\b/g,
  /\borca\.(?:exe|cmd|AppImage|deb|rpm|dmg|plist)\b/g,
  /[Uu]pstream Orca\b|\bOrca's upstream|\bOrca upstream/g,
  /基于 Orca|Based on Orca|\bOrca by Stably(?: AI)?|\bOrca's MIT|\bOrca \(MIT|\bOrca, MIT/g,
  /\bORCA-LICENSE\b/g,
  /\bcheck_orca_residue\w*/g,
  /mention of Orca/g
]

// Exact frozen/excluded repo paths and export conditions preserved inside comments and docs (C5 only,
// so C4's repo-path-missing and string-coupled-key categories stay unchanged).
export const C5_KEEP_PATTERNS = [
  /\borca-persisted-names(?:\.ts)?\b/g,
  /\bconfig\/nsis\/orca-[\w-]+\.nsh\b/g,
  /\borca-source\b/g
]

// Public plugin SDK names; the 1.8.0 replacements land in M4 together with the baseline update.
export const PLUGIN_SDK_NAMESPACES = [
  'api',
  'host',
  'panels',
  'on',
  'off',
  'hooks',
  'events',
  'storage',
  'commands',
  'translate',
  'shell',
  'files',
  'git',
  'terminal',
  'browser',
  'bots',
  'document',
  'observe',
  'workspace',
  'editor',
  'ui',
  'settings',
  'secrets',
  'agents',
  'notifications'
]
export const PLUGIN_SDK_PATTERNS = [
  /\b(?:window|globalThis|self)\.orca\b/g,
  /\bengines\s*\.\s*orca\b/g,
  /\bengines\s*\[\s*['"]orca['"]\s*\]/g,
  /(?<=(?:\bfrom|\bimport|\bimport\s*\(|\bdeclare\s+module)\s*['"])orca(?:\/[\w-]+)?(?=['"])/g,
  /\bactivate\s*\(\s*orca\b/g,
  new RegExp(`(?<![\\w.$])orca\\.(?:${PLUGIN_SDK_NAMESPACES.join('|')})\\b`, 'g')
]

// New plugin SDK names (applied by M4, listed so the report shows the target).
export const PLUGIN_SDK_TARGETS = {
  'window.orca': 'window.loft',
  'engines.orca': 'engines["agent-loft"]',
  'orca/testing': 'agent-loft/testing',
  'orca/host': 'agent-loft/host',
  "'orca' module": "'agent-loft'",
  'activate(orca)': 'activate(loft)',
  'orca.<namespace>': 'loft.<namespace>'
}

// URL schemes take the full product name, like the `agent-loft:` deep link. orca-plugin-frame is persisted (origin).
export const SCHEMES = [
  'orca-preview',
  'orca-media',
  'orca-jira-image',
  'orca-plugin-image',
  'orca-connector-avatar',
  'orca-extension-api'
]

// Code identifiers coupled to unchanged runtime string keys (SQLite JSON path, packaged JSON marker,
// injected guest/IPC globals, AppStore hook keys, lookup-table/i18n/telemetry keys). Held out of C3
// so C3 keeps zero runtime string-literal diffs vs main; C4/M5 handles them atomically with strings.
export const STRING_COUPLED_KEYS = new Set([
  '_orcaLifecycleRejection',
  'orcaSigningProvider',
  'orcaComment',
  'orcaBot',
  'orcaVisualsPrompt',
  '__ORCA_WEB_CLIENT__',
  '__orcaAdditive',
  '__orcaAtlasFontProbe',
  '__orcaBackendIpc',
  '__orcaCancelled',
  '__orcaContextMenu',
  '__orcaLayoutCacheOracleErrors',
  '__orcaPreserveOverlay',
  'activeOrcaProfileId',
  'orcaProfileAuthStatus',
  'orcaProfileAuthStatusError',
  'orcaProfileAuthStatusLoading',
  'orcaProfileSignInProgress',
  'orcaProfiles',
  'app_starred_orca',
  'chatSavedByNewerOrca',
  'chat_cannot_run_orca_commands',
  'idNeedsNewerOrca',
  'journalWrittenByNewerOrca',
  'orcaAccountOrgNotApproved',
  'orcaAccountOrgPolicyInvalid',
  'orcaJournalScanIncomplete',
  'orcaJournalScannerUnavailable',
  'orcaYaml',
  'orca_cli_feature_tip_setup_clicked',
  'orca_cli_feature_tip_setup_result',
  'orca_cli_feature_tip_shown',
  'orcadUnanswered',
  'savedByNewerOrca',
  'unreadOrcaYaml',
  'updateOrcaToKeepUsing',
  'updateOrcaToOpenChat'
])

// Paths: hard exclusions (no stage touches them), then per-stage scopes.
export const FROZEN_FILE = 'src/shared/legacy/orca-persisted-names.ts'
export const EXCLUDED = [
  { prefix: FROZEN_FILE, why: 'frozen legacy names (read by the M-line migrations)' },
  { prefix: 'src/main/legacy-migration/', why: 'migration code reads the old names' },
  {
    prefix: 'src/renderer/src/legacy-migration/',
    why: 'renderer storage migration reads the old names'
  },
  { prefix: 'LICENSE', why: "Orca's MIT license" },
  { prefix: 'resources/licenses/', why: 'bundled third-party license and notice files' },
  { prefix: 'AGENTS.md', why: 'describes the compatibility layer; edit by hand after the rename' },
  {
    prefix: 'packaging/',
    why: 'packaging, attribution, upstream.json, check_orca_residue.py; Windows patches are regenerated'
  },
  { prefix: 'native/computer-use-macos/', why: 'byte-pinned 1.6.1 helper' },
  { prefix: 'native/menu-bar-macos/', why: 'byte-pinned 1.6.1 helper' },
  { prefix: 'config/scripts/rename/', why: 'this tool' },
  {
    prefix: 'config/scripts/feature-inventory/',
    why: 'rename map and baseline of the parity guard'
  },
  {
    prefix: 'config/patches/',
    why: 'third-party pnpm patches (mutating breaks pnpm-lock patch hashes)'
  },
  {
    prefix: 'config/reliability-gates.jsonc',
    why: 'verbatim historical reliability gate receipts'
  },
  {
    prefix: 'src/shared/i18n/loft-i18n-instance.ts',
    why: 'runtime brand rewriter itself matches Orca/ORCA to display Agent Loft'
  },
  { prefix: 'resources/plugins/types/', why: 'plugin SDK typings (M4)' },
  { prefix: 'resources/plugins/declarative/', why: 'built plugin SDK runtime (M4 rebuilds it)' },
  { prefix: 'config/nsis/', why: 'Windows installer lock, ProgID and PATH entries (M4)' },
  { prefix: 'src/cli/skills/bundled-skill-guides.ts', why: 'generated; regenerate after C5' },
  {
    prefix: 'src/cli/skills/guides/agent-loft-plugin-authoring/references/cli.md',
    why: 'generated by generate-plugin-authoring-skill-references.mjs'
  },
  {
    prefix: 'src/cli/skills/guides/agent-loft-plugin-authoring/references/components.md',
    why: 'generated by generate-plugin-authoring-skill-references.mjs'
  },
  {
    prefix: 'src/cli/skills/guides/agent-loft-plugin-authoring/references/events.md',
    why: 'generated by generate-plugin-authoring-skill-references.mjs'
  },
  {
    prefix: 'src/cli/skills/guides/agent-loft-plugin-authoring/references/host-api.md',
    why: 'generated by generate-plugin-authoring-skill-references.mjs'
  },
  {
    prefix: 'src/cli/skills/guides/agent-loft-plugin-authoring/references/manifest.md',
    why: 'generated by generate-plugin-authoring-skill-references.mjs'
  },
  {
    prefix: 'src/cli/skills/guides/agent-loft-plugin-authoring/references/testing.md',
    why: 'generated by generate-plugin-authoring-skill-references.mjs'
  }
]
const EXCLUDED_PATTERNS = [
  {
    re: /(?:^|\/)(?:__goldens__|__fixtures__)\/.*\.txt$/,
    why: 'test golden snapshots and captured PTY transcripts'
  }
]
// Other native code needs a rebuild and carries process names; only the C1 package scope is renamed there.
export const C1_ONLY = ['native/', 'pnpm-lock.yaml']

export function exclusionFor(file) {
  return (
    EXCLUDED.find(
      (e) => file === e.prefix || (e.prefix.endsWith('/') && file.startsWith(e.prefix))
    ) ??
    EXCLUDED_PATTERNS.find((e) => e.re.test(file)) ??
    null
  )
}

const JS_EXT = /\.(?:[cm]?[jt]sx?|d\.ts)$/
const JSON_EXT = /\.json[c5]?$/
const CSS_EXT = /\.(?:css|scss|less)$/
const DOC_EXT = /\.(?:md|mdx|txt|rst)$/
const HASH_COMMENT_EXT =
  /\.(?:sh|bash|zsh|ps1|psm1|py|ya?ml|toml|rb|conf|ini|gitignore)$|(?:^|\/)(?:Dockerfile|Makefile|\.gitignore|\.npmrc)$/

export function fileKind(file) {
  if (JS_EXT.test(file)) {
    return 'script'
  }
  if (JSON_EXT.test(file)) {
    return 'json'
  }
  if (CSS_EXT.test(file)) {
    return 'css'
  }
  if (DOC_EXT.test(file)) {
    return 'doc'
  }
  if (/\.html?$/.test(file)) {
    return 'html'
  }
  return HASH_COMMENT_EXT.test(file) ? 'hash' : 'text'
}

// ---------------------------------------------------------------------------------------------
// Context collected once per tree.

/** Values of string literals in the frozen file; overlap with them means "persisted, do not touch". */
export function frozenValuesFrom(text) {
  const values = new Set()
  for (const seg of segmentScript(text)) {
    if ((seg.kind === 'string' || seg.kind === 'template') && !seg.specifier) {
      const v = text.slice(seg.start, seg.end)
      STEM_RE.lastIndex = 0
      if (STEM_RE.test(v)) {
        values.add(v)
      }
    }
  }
  STEM_RE.lastIndex = 0
  return [...values].sort((a, b) => b.length - a.length)
}

// Short values (`orca`, `orca:`, `orca.`) only protect a string that is exactly that value.
export const isExactOnly = (v) => v.length <= 5 && !v.startsWith('.')

const ENV_RE =
  /(?:process\.env\.|\b[A-Za-z0-9_]*[Ee]nv\.|\$env:|\$\{[#!]?|\$|%|['"`]|\bexport\s+)(ORCAD?_[A-Z0-9_]*)(?![A-Za-z0-9_])|(?<![A-Za-z0-9_])(ORCAD?_[A-Z0-9_]*)=/g

/** ORCA_* and ORCAD_* names used as environment variables anywhere in the tree. */
export function collectEnvNames(texts) {
  const names = new Set()
  for (const text of texts) {
    for (const m of text.matchAll(ENV_RE)) {
      const name = m[1] ?? m[2]
      if (name && name.length > 5) {
        names.add(name)
      }
    }
  }
  return names
}

// ---------------------------------------------------------------------------------------------
// Path map (C2).

export function renamePathSegment(segment, frozen) {
  const persisted = frozen.some((v) => !isExactOnly(v) && segment.includes(v))
  if (persisted || rangesOf(segment, KEEP_PATTERNS).length > 0) {
    return segment
  }
  return renameTokens(segment)
}

export function renamePath(file, frozen) {
  return file
    .split('/')
    .map((s) => renamePathSegment(s, frozen))
    .join('/')
}

/** Old → new file paths for files the stage may move; collisions keep their old path. */
export function buildPathMap(files, frozen) {
  const all = new Set(files)
  const map = new Map()
  const collisions = []
  for (const file of files) {
    if (exclusionFor(file) || C1_ONLY.some((p) => file.startsWith(p))) {
      continue
    }
    const next = renamePath(file, frozen)
    if (next === file) {
      continue
    }
    if (all.has(next)) {
      collisions.push({ from: file, to: next })
      continue
    }
    map.set(file, next)
  }
  const targets = new Map()
  for (const [from, to] of map) {
    if (targets.has(to)) {
      collisions.push({ from, to, with: targets.get(to) })
      map.delete(from)
    } else {
      targets.set(to, from)
    }
  }
  return { map, collisions }
}

const RESOLVE_EXTS = [
  '.ts',
  '.tsx',
  '.mts',
  '.cts',
  '.js',
  '.mjs',
  '.cjs',
  '.jsx',
  '.json',
  '.d.ts',
  '.css'
]
const ALIASES = [
  ['@/', 'src/renderer/src/'],
  ['@renderer/', 'src/renderer/src/']
]

/** Resolves a relative or aliased specifier to a tracked file and how the specifier spells it. */
export function resolveSpecifier(importer, spec, files) {
  let base
  let alias = null
  if (spec.startsWith('./') || spec.startsWith('../')) {
    base = path.posix.normalize(path.posix.join(path.posix.dirname(importer), spec))
  } else {
    const hit = ALIASES.find(([a]) => spec.startsWith(a))
    if (!hit) {
      return null
    }
    alias = hit
    base = hit[1] + spec.slice(hit[0].length)
  }
  if (files.has(base)) {
    return { target: base, form: 'exact', alias }
  }
  for (const ext of RESOLVE_EXTS) {
    if (files.has(base + ext)) {
      return { target: base + ext, form: 'ext', ext, alias }
    }
  }
  for (const ext of RESOLVE_EXTS) {
    if (files.has(`${base}/index${ext}`)) {
      return { target: `${base}/index${ext}`, form: 'index', ext, alias }
    }
  }
  const js = /\.([cm]?)jsx?$/.exec(base)
  if (js) {
    const stem = base.slice(0, -js[0].length)
    for (const ext of ['.ts', '.tsx', '.mts', '.cts']) {
      if (files.has(stem + ext)) {
        return { target: stem + ext, form: 'js-for-ts', ext: js[0], tsExt: ext, alias }
      }
    }
  }
  return null
}

export function respell(newImporter, newTarget, resolved) {
  let p = newTarget
  if (resolved.form === 'ext') {
    p = p.slice(0, -resolved.ext.length)
  } else if (resolved.form === 'index') {
    p = p.slice(0, -`/index${resolved.ext}`.length)
  } else if (resolved.form === 'js-for-ts') {
    p = p.slice(0, -resolved.tsExt.length) + resolved.ext
  }
  if (resolved.alias) {
    return resolved.alias[0] + p.slice(resolved.alias[1].length)
  }
  let rel = path.posix.relative(path.posix.dirname(newImporter), p)
  if (!rel.startsWith('.')) {
    rel = `./${rel}`
  }
  return rel
}

export function rangesOf(text, patterns) {
  const out = []
  for (const re of patterns) {
    re.lastIndex = 0
    for (const m of text.matchAll(re)) {
      out.push([m.index, m.index + m[0].length])
    }
  }
  return out
}
