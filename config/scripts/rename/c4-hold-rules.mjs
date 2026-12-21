// Shell-var, i18n, SQL frozen-prefix, dual-compat, and repo-path hold detectors for C4.
import { STEM_RE, isExactOnly, renameTokens } from './rename-rules.mjs'
import {
  C4_HELD_NOTES,
  C4_HOLD_RULES,
  collectHeldShellVars,
  computeC4HoldRanges,
  exactC4HoldFor,
  formatC4HoldsTsv
} from './c4-hold-patterns.mjs'

export {
  C4_HELD_NOTES,
  C4_HOLD_RULES,
  collectHeldShellVars,
  computeC4HoldRanges,
  exactC4HoldFor,
  formatC4HoldsTsv
}

const CJK_CHAR_RE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u
const CJK_PUNCT_RE =
  /[\u3000-\u303F\uFF00-\uFFEF·•—–‘’“”《》〈〉「」『』【】（）〔〕：；！？，、。]/
const PROSE_EDGE_RE = /[\s"'`([*>}|]/
const PROSE_TAIL_RE = /[\s"'`)\]*<|]/

/** True when `[s, e]` is a standalone prose word (handles Latin, CJK scripts/punctuation, and Markdown italics). */
export function isProse(text, s, e) {
  const before = text[s - 1] ?? ' '
  let end = e
  const word = text.slice(s, e)
  if ((text[end] === "'" || text[end] === '’') && text[end + 1] === 's') {
    end += 2
  } else if (word === 'Orca' && (text[end] === "'" || text[end] === '’')) {
    let k = end + 1
    while (k < text.length && /\p{L}/u.test(text[k])) {
      k++
    }
    if (k > end + 1) {
      end = k
    }
  }
  const after = text[end] ?? ' '
  if (before === '_' && after === '_') {
    return !/[A-Za-z0-9_]/.test(text[s - 2] ?? '') && !/[A-Za-z0-9_]/.test(text[end + 1] ?? '')
  }
  if (!PROSE_EDGE_RE.test(before) && !CJK_CHAR_RE.test(before) && !CJK_PUNCT_RE.test(before)) {
    return false
  }
  if (/[.,;:!?]/.test(after)) {
    const nextAfter = text[end + 1] ?? ' '
    return (
      /[\s"'`)\]|]/.test(nextAfter) || CJK_CHAR_RE.test(nextAfter) || CJK_PUNCT_RE.test(nextAfter)
    )
  }
  if (after === '\\') {
    const k = text[end + 1] === '\\' ? end + 2 : end + 1
    if (/[.,;:!?]/.test(text[k] ?? '')) {
      return /[\s"'`)\]|]/.test(text[k + 1] ?? ' ')
    }
  }
  return PROSE_TAIL_RE.test(after) || CJK_CHAR_RE.test(after) || CJK_PUNCT_RE.test(after)
}

export const EN_LOCALE_FILE = 'src/renderer/src/i18n/locales/en.json'
export const PROTECTED_COPY_KEYS_FILE = 'src/shared/plugins/languages/protected-copy-keys.json'

const SHELL_VAR_TOKEN_RE = /^_*orcad?_[a-z0-9_]*$/

const SHELL_VAR_COLLECT_RES = [
  /\$(?:\{[#!]?)?(_*orcad?_[a-z][a-z0-9_]*)(?![A-Za-z0-9_])/g,
  /(?<![A-Za-z0-9_])(_*orcad?_[a-z][a-z0-9_]*)\+?=(?!=)/g,
  /\b(?:read(?:[ \t]+-[a-zA-Z]+){0,4}|for|local|unset|export|readonly|typeset|declare|printf[ \t]+-v)[ \t]+(?:[a-z_][a-z0-9_]*[ \t]+){0,3}(_*orcad?_[a-z][a-z0-9_]*)(?![A-Za-z0-9_])/g,
  /(?:\bdefined\s+|%|!|\b(?:call|goto)\s+:)(_*orcad?_[a-z][a-z0-9_]*)(?![A-Za-z0-9_])/g,
  /(?<![A-Za-z0-9_])(_*orcad?_[a-z][a-z0-9_]*)\s*\(\s*\)/g,
  /\bfunction\s+(_*orcad?_[a-z][a-z0-9_]*)(?![A-Za-z0-9_])/g,
  /\bescapeCurlConfigValueLines\(\s*['"](_*orcad?_[a-z][a-z0-9_]*)['"]/g,
  /\bconst\s+[A-Z0-9_]*(?:VAR|VARIABLE|LABEL|FUNCTION(?:_NAME)?)\s*=\s*['"](_*orcad?_[a-z][a-z0-9_]*)['"]/g
]

/** Collects lowercase `orca_*` / `orcad_*` shell variable and function names across the tree. */
export function collectShellVars(texts) {
  const vars = new Set()
  for (const text of texts) {
    if (!/orca|orcad/.test(text)) {
      continue
    }
    for (const re of SHELL_VAR_COLLECT_RES) {
      re.lastIndex = 0
      for (const m of text.matchAll(re)) {
        vars.add(m[1])
      }
    }
  }
  return vars
}

/** Extracts contiguous lowercase shell-var word `[a-z0-9_]` covering `[s, e]`. */
export function shellVarAt(text, s, e) {
  let a = s
  let b = e
  while (a > 0 && /[a-z0-9_]/.test(text[a - 1])) {
    a--
  }
  while (b < text.length && /[a-z0-9_]/.test(text[b])) {
    b++
  }
  if ((a > 0 && /[A-Z]/.test(text[a - 1])) || (b < text.length && /[A-Z]/.test(text[b]))) {
    return null
  }
  const word = text.slice(a, b)
  if (!SHELL_VAR_TOKEN_RE.test(word)) {
    return null
  }
  return { start: a, end: b, text: word }
}

/** True when `[start, end]` sits in immediate local shell var/function syntax (even without tree scan). */
export function isLocalShellVarSyntax(text, start, end) {
  const before = text.slice(Math.max(0, start - 32), start)
  const after = text.slice(end, Math.min(text.length, end + 16))
  if (/(?:\$|\$\{[#!]?)$/.test(before)) {
    return true
  }
  if (
    (before.endsWith('%') && after.startsWith('%')) ||
    (before.endsWith('!') && after.startsWith('!'))
  ) {
    return true
  }
  if (/^\+?=(?!=)/.test(after) || /^\s*\(\s*\)/.test(after)) {
    return true
  }
  if (
    /(?:\b(?:read(?:[ \t]+-[a-zA-Z]+){0,4}|for|local|unset|export|readonly|typeset|declare|function|defined)|printf[ \t]+-v)[ \t]+(?:[a-z_][a-z0-9_]*[ \t]+){0,3}$/.test(
      before
    )
  ) {
    return true
  }
  return /(?:\b(?:call|goto)\s+:|(?:^|\n)\s*:)$/.test(before)
}

/** Collects i18n full keys, prefixes, and non-trivial segments containing an Orca stem from locale catalogs. */
export function collectI18nKeys(texts) {
  const fullKeys = new Set()
  const prefixes = new Set()
  const segments = new Set()

  const recordKey = (full) => {
    STEM_RE.lastIndex = 0
    if (!STEM_RE.test(full)) {
      return
    }
    fullKeys.add(full)
    const parts = full.split('.')
    for (let i = 0; i < parts.length; i++) {
      STEM_RE.lastIndex = 0
      if (STEM_RE.test(parts[i]) && parts[i] !== 'orca' && parts[i] !== 'Orca') {
        segments.add(parts[i])
      }
      if (i < parts.length - 1) {
        const pref = parts.slice(0, i + 1).join('.')
        STEM_RE.lastIndex = 0
        if (STEM_RE.test(pref)) {
          prefixes.add(pref)
          prefixes.add(`${pref}.`)
        }
      }
    }
  }

  const enText = texts.get(EN_LOCALE_FILE)
  if (enText) {
    try {
      const parsed = JSON.parse(enText)
      const walk = (obj, prefix) => {
        for (const [k, v] of Object.entries(obj)) {
          const full = prefix ? `${prefix}.${k}` : k
          if (v && typeof v === 'object' && !Array.isArray(v)) {
            walk(v, full)
          } else {
            recordKey(full)
          }
        }
      }
      walk(parsed, '')
    } catch {
      // Ignore malformed JSON in synthetic fixtures.
    }
  }

  const protectedText = texts.get(PROTECTED_COPY_KEYS_FILE)
  if (protectedText) {
    try {
      const parsed = JSON.parse(protectedText)
      const list = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed?.keys)
          ? parsed.keys
          : Object.keys(parsed ?? {})
      for (const item of list) {
        if (typeof item === 'string') {
          recordKey(item)
        }
      }
    } catch {
      // Ignore malformed JSON in synthetic fixtures.
    }
  }

  return { fullKeys, prefixes, segments }
}

const I18N_CALL_BEFORE_RE =
  /(?:\b(?:i18n\s*\.\s*t|t|translate|translateMain|translateEnglish|tMain|translateKey)\s*\(\s*|\bi18nKey\s*=\s*\{?\s*)$/

/** True when a string/template segment is the key (first argument) of an i18n lookup call or `i18nKey` prop. */
export function isI18nCallFirstArg(text, seg) {
  if (seg.kind !== 'string' && seg.kind !== 'template') {
    return false
  }
  const quotePos = seg.start - 1
  if (quotePos < 0) {
    return false
  }
  const q = text[quotePos]
  if (q !== "'" && q !== '"' && q !== '`') {
    return false
  }
  const before = text.slice(Math.max(0, quotePos - 60), quotePos)
  return I18N_CALL_BEFORE_RE.test(before)
}

/** Checks whether the match at `[s, e]` inside `seg` is an i18n key (direct call, full key, prefix, or indirect key). */
export function isI18nKeyMatch(text, seg, s, e, ctx) {
  if (seg.ctx !== 'string' && seg.ctx !== 'template') {
    return false
  }
  const body = text.slice(seg.start, seg.end)
  if (isI18nCallFirstArg(text, seg) && !/\s/.test(body)) {
    return true
  }
  const i18n = ctx.i18nKeys
  if (!i18n) {
    return false
  }
  if (i18n.fullKeys.has(body) || i18n.segments.has(body)) {
    return true
  }
  if (seg.kind === 'template') {
    for (const pref of i18n.prefixes) {
      if (body === pref || body.startsWith(pref)) {
        return true
      }
    }
  }
  let a = s
  let b = e
  while (a > seg.start && /[A-Za-z0-9_.-]/.test(text[a - 1])) {
    a--
  }
  while (b < seg.end && /[A-Za-z0-9_.-]/.test(text[b])) {
    b++
  }
  const dotted = text.slice(a, b)
  return dotted.includes('.') && (i18n.fullKeys.has(dotted) || i18n.prefixes.has(dotted))
}

/** True when an exact-only frozen prefix (`orca:`, `orca;`) sits inside SQL LIKE/GLOB or a wildcard/quoted pattern. */
export function isFrozenPrefixPattern(text, seg, s, e, ctx) {
  if (seg.ctx !== 'string' && seg.ctx !== 'template') {
    return false
  }
  for (const v of ctx.frozen) {
    if (!isExactOnly(v) || (!v.endsWith(':') && !v.endsWith(';'))) {
      continue
    }
    if (!text.startsWith(v, s)) {
      continue
    }
    const before = s > seg.start ? text[s - 1] : ''
    const after = text[s + v.length] ?? ''
    if (after === '%' || after === '*') {
      return true
    }
    if ((before === "'" && after === "'") || (before === '"' && after === '"')) {
      return true
    }
  }
  return false
}

const DUAL_NEW_NAME_RE = /(?:agent[-_ ]?loft|\bloftd?\b)/i

/** Detects dual-compatibility regexes/alternations, plugin SDK regex guards, and standalone `orca` regex atoms. */
export function dualCompatHoldFor(text, seg, s, e) {
  const beforeCommentWindow = text.slice(Math.max(0, seg.start - 260), seg.start)
  const legacyIdx = beforeCommentWindow.lastIndexOf('// legacy-read:')
  if (legacyIdx !== -1) {
    const afterComment = beforeCommentWindow.slice(legacyIdx)
    const nl = afterComment.indexOf('\n')
    if (nl !== -1) {
      const between = afterComment.slice(nl + 1)
      const newlines = (between.match(/\n/g) ?? []).length
      if (newlines <= 1 && !/[;{}]/.test(between)) {
        return {
          category: 'dual-compat',
          why: 'statement annotated with // legacy-read: compatibility comment'
        }
      }
    }
  }
  const body = text.slice(seg.start, seg.end)
  if (seg.ctx === 'regex') {
    if (/^\/\^orca\(\\\/\|\$\)\/[a-z]*$/.test(body)) {
      return { category: 'plugin-sdk', why: 'plugin SDK module specifier guard regex' }
    }
    if (body.startsWith('/\\bOrca\\b') || /\(\?=orca\b/.test(body)) {
      return {
        category: 'dual-compat',
        why: 'brand-absence, brand-rewriter, or bare-CLI guard regex'
      }
    }
    if (body.includes('|') && DUAL_NEW_NAME_RE.test(body)) {
      return {
        category: 'dual-compat',
        why: 'dual-compatibility regex alternation matching both old and new names'
      }
    }
    const afterRegex = text.slice(seg.end, Math.min(text.length, seg.end + 40))
    if (/^\s*,\s*['"`][^'"`]*(?:Agent Loft|agent-loft)/.test(afterRegex)) {
      return { category: 'dual-compat', why: 'brand-rewriter regex targeting Agent Loft' }
    }
    const token = text.slice(s, e)
    if (token === 'orca') {
      const before = text[s - 1] ?? ''
      const after = text[e] ?? ''
      const atomBefore =
        /^[\^|(:/\]` )]$/.test(before) || text.slice(Math.max(0, s - 2), s) === '\\b'
      const atomAfter =
        /^[$|)/(\s]$/.test(after) || text.slice(e, Math.min(text.length, e + 2)) === '\\b'
      if (atomBefore && atomAfter) {
        return {
          category: 'dual-compat',
          why: 'regex matching bare legacy "orca" discriminant, CLI command, or handle'
        }
      }
    }
    return null
  }
  if (seg.ctx === 'string' || seg.ctx === 'template') {
    if (/\(\?=orca\b/.test(body)) {
      return { category: 'dual-compat', why: 'bare-CLI command guard regex source' }
    }
    if (body.includes('|') && DUAL_NEW_NAME_RE.test(body) && /\([^)]*\|[^)]*\)/.test(body)) {
      return {
        category: 'dual-compat',
        why: 'dual-compatibility alternation pattern matching both old and new names'
      }
    }
    if (body.includes('[Orca:')) {
      const beforeSeg = text.slice(Math.max(0, seg.start - 80), seg.start)
      if (
        body.includes('[Agent Loft:') ||
        /\bTOOK_OVER_TURN_PREFIX\s*,\s*['"`]?$/.test(beforeSeg) ||
        /\[Agent Loft:[^\n]{0,60},\s*['"`]?$/.test(beforeSeg)
      ) {
        return {
          category: 'dual-compat',
          why: 'dual-compatibility legacy [Orca: ...] marker paired with Agent Loft'
        }
      }
    }
  }
  return null
}

const REPO_PATH_RE = /[\w@~$.*{}-]*(?:\/[\w@~$.*{}-]+)+\/?/g
const ASSET_OR_BUILD_TOP_DIRS = new Set([
  'public',
  'out',
  'build',
  'dist',
  'bin',
  'assets',
  'static',
  'native',
  'resources',
  'config',
  'packaging',
  'src',
  'docs',
  'tests'
])

function globToRegExp(glob) {
  const escaped = glob.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*')
  return new RegExp(`^${escaped}$`)
}

/**
 * General repo-path existence check: holds any string naming a repo/asset file or folder
 * whose renamed path would not exist after C2 (e.g. `.oxlintrc.json:559`, `public/whats-new/...`).
 */
export function missingRepoPathHoldFor(text, seg, s, e, ctx) {
  if (seg.ctx !== 'string' && seg.ctx !== 'template') {
    return null
  }
  const body = text.slice(seg.start, seg.end)
  REPO_PATH_RE.lastIndex = 0
  for (const m of body.matchAll(REPO_PATH_RE)) {
    const tokStart = seg.start + m.index
    const tokEnd = tokStart + m[0].length
    if (s < tokStart || e > tokEnd) {
      continue
    }
    const beforeTok = text.slice(Math.max(seg.start, tokStart - 16), tokStart)
    if (beforeTok.endsWith('://') || m[0].includes('://')) {
      continue
    }
    const raw = m[0]
    const norm = raw.replace(/^\.\//, '').replace(/^\/+/, '').replace(/\/+$/, '')
    if (!norm) {
      continue
    }
    const renamed = renameTokens(norm)
    if (renamed === norm) {
      continue
    }
    if (ctx.files?.has(norm) || ctx.origDirs?.has(norm)) {
      if (!ctx.postRenameFiles?.has(renamed) && !ctx.postRenameDirs?.has(renamed)) {
        return {
          start: tokStart,
          end: tokEnd,
          category: 'repo-path-missing',
          why: `renamed repo path "${renamed}" does not exist`
        }
      }
      continue
    }
    if (norm.includes('*') && ctx.files) {
      const origRe = globToRegExp(norm)
      const matchedOrig = [...ctx.files].some((f) => origRe.test(f))
      if (matchedOrig) {
        const nextRe = globToRegExp(renamed)
        const matchedNext = [...(ctx.postRenameFiles ?? [])].some((f) => nextRe.test(f))
        if (!matchedNext) {
          return {
            start: tokStart,
            end: tokEnd,
            category: 'repo-path-missing',
            why: `renamed repo glob "${renamed}" matches no files`
          }
        }
      }
      continue
    }
    const firstSeg = norm.split('/')[0]
    const isKnownTop = ASSET_OR_BUILD_TOP_DIRS.has(firstSeg) || ctx.topLevel?.has(firstSeg)
    const hasFileExt = /\.[A-Za-z0-9]{1,8}$/.test(norm)
    if (
      isKnownTop &&
      !raw.startsWith('/') &&
      (hasFileExt || firstSeg === 'public' || firstSeg === 'native' || firstSeg === 'out') &&
      !ctx.postRenameFiles?.has(renamed) &&
      !ctx.postRenameDirs?.has(renamed)
    ) {
      return {
        start: tokStart,
        end: tokEnd,
        category: 'repo-path-missing',
        why: `renamed repo/asset path "${renamed}" does not exist`
      }
    }
  }
  return null
}

/** True when `word` at `end` is an internal `orcaProfiles:<Method>` IPC channel (renamable in C4). */
export function isOrcaProfilesIpcChannel(text, word, end) {
  return word === 'orcaProfiles' && /^:[A-Za-z]\w*/.test(text.slice(end))
}

/** Detects ORCA_* / ORCAD_* environment variable tokens and prefixes owned by M10. */
export function envHoldFor(word, envWord, isCode, isC5, isFrozen, ctx) {
  const tok = isCode ? word : envWord
  const upper = tok.text.toUpperCase()
  const isUppercaseEnv = !isCode && /^ORCAD?_[A-Z0-9_]*$/.test(tok.text)
  const isKnownEnv =
    (upper.startsWith('ORCA_') || upper.startsWith('ORCAD_')) &&
    (isCode || !isFrozen) &&
    (ctx.envNames.has(upper) ||
      upper === 'ORCA_' ||
      upper === 'ORCAD_' ||
      /^ORCA_MCP_STDIO_TARGET_\d+$/.test(upper))
  if (!isUppercaseEnv && !isKnownEnv) {
    return null
  }
  const target = upper.startsWith('ORCAD_')
    ? `AGENT_LOFT_DAEMON_${upper.slice(6)}`
    : `AGENT_LOFT_${upper.slice(5)}`
  return {
    start: tok.start,
    end: tok.end,
    target,
    extra: isCode
      ? { c4Hold: false }
      : { why: 'ORCA_*/ORCAD_* env name or prefix owned by M10', c4Hold: !isC5 }
  }
}

/** Evaluates all C4-specific hold rules for one non-code, non-C5 match `[s, e]`. */
export function matchC4Hold(text, seg, body, s, e, segC4Holds, ctx) {
  if (isI18nKeyMatch(text, seg, s, e, ctx)) {
    return {
      start: s,
      end: e,
      category: 'i18n-key',
      holdString: body,
      why: 'i18n translation key (moves atomically with locale JSON keys in C4b)'
    }
  }
  const sv = shellVarAt(text, s, e)
  if (sv && (ctx.shellVars?.has(sv.text) || isLocalShellVarSyntax(text, sv.start, sv.end))) {
    return {
      start: sv.start,
      end: sv.end,
      category: 'shell-var',
      why: 'lowercase shell variable/function held on both LHS and RHS in C4'
    }
  }
  const dual = dualCompatHoldFor(text, seg, s, e)
  if (dual) {
    return { start: s, end: e, category: dual.category, holdString: body, why: dual.why }
  }
  const exactHold = exactC4HoldFor(body)
  if (exactHold) {
    return {
      start: seg.start,
      end: seg.end,
      category: exactHold.category,
      holdString: body,
      why: exactHold.why
    }
  }
  const heldRule = segC4Holds.find((r) => s < r.end && e > r.start)
  if (heldRule) {
    return {
      start: heldRule.start,
      end: heldRule.end,
      category: heldRule.category,
      holdString: text.slice(heldRule.start, heldRule.end),
      why: heldRule.why
    }
  }
  const missingPath = missingRepoPathHoldFor(text, seg, s, e, ctx)
  if (missingPath) {
    return {
      start: missingPath.start,
      end: missingPath.end,
      category: missingPath.category,
      holdString: text.slice(missingPath.start, missingPath.end),
      why: missingPath.why
    }
  }
  return null
}
