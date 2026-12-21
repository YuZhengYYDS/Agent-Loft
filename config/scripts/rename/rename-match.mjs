// Per-file matching for orca-to-loft.mjs: finds every Orca match and the stage that renames it.
import {
  ALLOWLIST_STAGE,
  C1_ONLY,
  KEEP_PATTERNS,
  PLUGIN_SDK_PATTERNS,
  SCHEMES,
  STEM_RE,
  STRING_COUPLED_KEYS,
  exclusionFor,
  fileKind,
  isExactOnly,
  rangesOf,
  renameStem,
  renameTokens,
  resolveSpecifier,
  respell
} from './rename-rules.mjs'
import { segmentScript } from './js-segments.mjs'
import {
  findCommentPropertyKeyRanges,
  findDocPropertyKeyRanges,
  findPropertyKeyEntries
} from './property-positions.mjs'
import {
  computeC4HoldRanges,
  dualCompatHoldFor,
  isFrozenPrefixPattern,
  isProse,
  matchC4Hold
} from './c4-hold-rules.mjs'

// ---------------------------------------------------------------------------------------------
// Per-file analysis.

const overlaps = (ranges, s, e) => ranges.some(([a, b]) => s < b && e > a)

function frozenRanges(text, frozen) {
  const out = []
  for (const v of frozen) {
    if (isExactOnly(v)) {
      continue
    }
    let i = text.indexOf(v)
    while (i !== -1) {
      out.push([i, i + v.length])
      i = text.indexOf(v, i + 1)
    }
  }
  return out
}

// A repo path inside text: rewritten in C2 when its file or directory moves.
const PATHISH_RE = /[\w@~$.{}-]*(?:\/[\w@~$.{}-]+)+\/?|[\w@~$.{}-]+\.[A-Za-z0-9]+/g

function mapRepoPath(token, ctx) {
  const parts = token.split('/')
  for (let i = 0; i < parts.length; i++) {
    if (!ctx.topLevel.has(parts[i])) {
      continue
    }
    for (let j = parts.length; j > i + 1; j--) {
      const key = parts.slice(i, j).join('/')
      const mapped = ctx.pathMap.get(key) ?? ctx.dirMap.get(key)
      if (mapped) {
        return [...parts.slice(0, i), mapped, ...parts.slice(j)].join('/')
      }
    }
  }
  return null
}

/** Text spans and their context for every kind of file. */
function contexts(file, text) {
  const kind = fileKind(file)
  if (kind === 'script' || kind === 'json') {
    return segmentScript(text).map((s) => ({
      ...s,
      ctx: s.kind === 'code' ? (kind === 'json' ? 'string' : 'code') : s.kind
    }))
  }
  if (kind === 'doc') {
    return [{ start: 0, end: text.length, ctx: 'doc' }]
  }
  if (kind === 'css') {
    return segmentScript(text).map((s) => ({
      ...s,
      ctx: s.kind === 'comment' ? 'comment' : 'string'
    }))
  }
  const out = []
  let pos = 0
  for (const line of text.split('\n')) {
    const isComment =
      kind === 'hash'
        ? /^\s*#/.test(line)
        : kind === 'html'
          ? /^\s*<!--/.test(line)
          : /^\s*(?:#|\/\/|;|REM\b)/.test(line)
    out.push({ start: pos, end: pos + line.length, ctx: isComment ? 'comment' : 'string' })
    pos += line.length + 1
  }
  return out
}

function typeKeyRanges(text) {
  const out = []
  const re = /\b(?:Pick|Omit)\s*</g
  for (const m of text.matchAll(re)) {
    let i = m.index + m[0].length
    let depth = 1
    let paren = 0
    let bracket = 0
    let brace = 0
    let commaPos = -1
    const n = text.length
    while (i < n && depth > 0) {
      const c = text[i]
      const next = text[i + 1]
      if (c === '/' && next === '/') {
        while (i < n && text[i] !== '\n') {
          i++
        }
        continue
      }
      if (c === '/' && next === '*') {
        const close = text.indexOf('*/', i + 2)
        i = close === -1 ? n : close + 2
        continue
      }
      if (c === "'" || c === '"' || c === '`') {
        const q = c
        i++
        while (i < n && text[i] !== q) {
          i += text[i] === '\\' ? 2 : 1
        }
        i++
        continue
      }
      if (c === '=' && next === '>') {
        i += 2
        continue
      }
      if (c === '(') {
        paren++
      } else if (c === ')') {
        paren--
      } else if (c === '[') {
        bracket++
      } else if (c === ']') {
        bracket--
      } else if (c === '{') {
        brace++
      } else if (c === '}') {
        brace--
      } else if (paren === 0 && bracket === 0 && brace === 0) {
        if (c === '<') {
          depth++
        } else if (c === '>') {
          depth--
          if (depth === 0) {
            if (commaPos !== -1) {
              out.push([commaPos + 1, i])
            }
            break
          }
        } else if (c === ',' && depth === 1 && commaPos === -1) {
          commaPos = i
        }
      }
      i++
    }
  }
  return out
}

function isIdentifierStringContext(text, seg, typeKeys) {
  if (overlaps(typeKeys, seg.start, seg.end)) {
    return true
  }
  const quoteStart = seg.start - 1
  const quoteEnd = seg.end + 1
  const before = text.slice(Math.max(0, quoteStart - 80), quoteStart)
  const after = text.slice(quoteEnd, Math.min(text.length, quoteEnd + 20))
  // TypeScript indexed-access type: `SomeType['orcaProp']`
  if (/\b[A-Z][a-z]\w*(?:<[^>\n]*>)?\s*\[\s*$/.test(before) && /^\s*\]/.test(after)) {
    return true
  }
  // Test spy method names: `vi.spyOn(target, 'orcaMethod')` / `jest.spyOn(target, 'orcaMethod')`
  if (/\bspyOn\s*\([^,\n]+,\s*$/.test(before)) {
    return true
  }
  return false
}

/**
 * Every Orca match in one file with the stage that renames it (null: no C stage; see `category`).
 * @returns {{start:number,end:number,from:string,to:string|null,stage:string|null,category:string}[]}
 */
export function analyzeFile(file, text, ctx) {
  const excluded = exclusionFor(file)
  const c1Only = C1_ONLY.some((p) => file.startsWith(p))
  const keep = rangesOf(text, KEEP_PATTERNS)
  const sdk = rangesOf(text, PLUGIN_SDK_PATTERNS)
  // In code only the global and the manifest key are public; a local `orca` variable is renamed with its uses.
  const sdkCode = rangesOf(text, PLUGIN_SDK_PATTERNS.slice(0, 3))
  const frozen = frozenRanges(text, ctx.frozen)
  const kind = fileKind(file)
  const typeKeys = kind === 'script' ? typeKeyRanges(text) : []
  const propEntries =
    kind === 'script'
      ? findPropertyKeyEntries(text, false)
      : kind === 'json'
        ? findPropertyKeyEntries(text, true)
        : []
  const propKeys =
    kind === 'doc' ? findDocPropertyKeyRanges(text) : propEntries.map((e) => [e.start, e.end])
  const allowlist = ctx.propertyAllowlist ?? null
  const matches = []
  const taken = []
  const add = (m) => {
    if (overlaps(taken, m.start, m.end)) {
      return
    }
    taken.push([m.start, m.end])
    matches.push(m)
  }
  const fixed = (start, end, category, to = null, extra = null) =>
    add({
      start,
      end,
      from: text.slice(start, end),
      to,
      stage: null,
      category,
      ...extra
    })

  for (const seg of contexts(file, text)) {
    const body = text.slice(seg.start, seg.end)
    STEM_RE.lastIndex = 0
    if (!STEM_RE.test(body)) {
      continue
    }

    // C1: workspace package scope, everywhere outside the hard exclusions.
    for (const m of body.matchAll(/@orca\//g)) {
      const s = seg.start + m.index
      if (excluded) {
        fixed(s, s + 6, 'excluded')
      } else {
        add({
          start: s,
          end: s + 6,
          from: '@orca/',
          to: '@agent-loft/',
          stage: 'c1',
          category: 'package'
        })
      }
    }
    if (excluded || c1Only) {
      STEM_RE.lastIndex = 0
      for (const m of body.matchAll(STEM_RE)) {
        const s = seg.start + m.index
        fixed(s, s + m[0].length, excluded ? 'excluded' : 'native')
      }
      continue
    }

    // C2: module specifiers and repo paths.
    if (seg.ctx === 'string' && seg.specifier) {
      const resolved = resolveSpecifier(file, body, ctx.files)
      if (resolved) {
        const newImporter = ctx.pathMap.get(file) ?? file
        const newTarget = ctx.pathMap.get(resolved.target) ?? resolved.target
        if (newImporter !== file || newTarget !== resolved.target) {
          const next = respell(newImporter, newTarget, resolved)
          if (next !== body) {
            add({
              start: seg.start,
              end: seg.end,
              from: body,
              to: next,
              stage: 'c2',
              category: 'import'
            })
          }
        }
        // An import that does not move keeps its text, even if it names orca (e.g. the frozen file).
        STEM_RE.lastIndex = 0
        for (const m of body.matchAll(STEM_RE)) {
          const s = seg.start + m.index
          fixed(s, s + m[0].length, 'import-unchanged')
        }
        continue
      }
    }
    if (seg.ctx !== 'code' && seg.ctx !== 'regex') {
      PATHISH_RE.lastIndex = 0
      for (const m of body.matchAll(PATHISH_RE)) {
        if (!/orca|Orca/.test(m[0])) {
          continue
        }
        const mapped = mapRepoPath(m[0], ctx)
        if (mapped && mapped !== m[0]) {
          const s = seg.start + m.index
          add({
            start: s,
            end: s + m[0].length,
            from: m[0],
            to: mapped,
            stage: 'c2',
            category: 'repo-path'
          })
        }
      }
    }
    // Relative imports of a file that moves, written as a specifier the resolver could not see.
    if (seg.ctx === 'string' && seg.specifier) {
      STEM_RE.lastIndex = 0
      for (const m of body.matchAll(STEM_RE)) {
        const s = seg.start + m.index
        const category =
          sdk.length && overlaps(sdk, s, s + m[0].length) ? 'plugin-sdk' : 'specifier-unresolved'
        fixed(s, s + m[0].length, category)
      }
      continue
    }

    const commentPropKeys =
      seg.ctx === 'comment' ? findCommentPropertyKeyRanges(body, seg.start) : []
    const segC4Holds =
      seg.ctx !== 'code' && seg.ctx !== 'comment' && seg.ctx !== 'doc'
        ? computeC4HoldRanges(body, seg.start)
        : []

    STEM_RE.lastIndex = 0
    for (const m of body.matchAll(STEM_RE)) {
      const s = seg.start + m.index
      const e = s + m[0].length
      const isC5 = seg.ctx === 'comment' || seg.ctx === 'doc'
      const isCode = seg.ctx === 'code'
      if (overlaps(keep, s, e)) {
        fixed(s, e, 'keep', null, { c4Hold: !isCode && !isC5 })
        continue
      }
      if (overlaps(isCode ? sdkCode : sdk, s, e)) {
        fixed(s, e, 'plugin-sdk', null, { c4Hold: !isCode && !isC5 })
        continue
      }
      const word = wordAt(text, s, e)
      const envWord = identWordAt(text, s, e)
      const envHold = envHoldFor(word, envWord, isCode, isC5, overlaps(frozen, s, e), ctx)
      if (envHold) {
        fixed(envHold.start, envHold.end, 'env', envHold.target, envHold.extra)
        continue
      }
      if (
        allowlist &&
        propEntries.length > 0 &&
        (seg.ctx === 'code' || seg.ctx === 'string' || seg.ctx === 'template')
      ) {
        const entry = propEntries.find((p) => p.start <= s && e <= p.end)
        if (entry) {
          const keyName = text.slice(entry.start, entry.end)
          if (seg.ctx === 'code') {
            if (ctx.frozen.includes(keyName)) {
              fixed(entry.start, entry.end, 'persisted-key', null, { c4Hold: false })
              continue
            }
          } else if (
            overlaps(frozen, s, e) ||
            isExactFrozen(text, seg, ctx) ||
            ctx.frozen.includes(keyName)
          ) {
            fixed(entry.start, entry.end, 'persisted', null, { c4Hold: true })
            continue
          }
          if (allowlist.has(keyName)) {
            const renamed = renameTokens(keyName)
            add({
              start: entry.start,
              end: entry.end,
              from: keyName,
              to: entry.shorthand ? `${renamed}: ${keyName}` : renamed,
              stage: ALLOWLIST_STAGE,
              category: entry.shorthand ? 'property-shorthand' : 'property-key',
              propertyKey: keyName
            })
            continue
          }
          fixed(entry.start, entry.end, 'property-key', null, { c4Hold: false })
          continue
        }
      }
      if (isCode) {
        // A bare `orca`/`orcad` is a manifest key, a record key or the plugin global as often as a variable.
        if (/^(?:orca|Orca|orcad|Orcad)$/.test(word.text)) {
          fixed(word.start, word.end, 'bare-identifier', renameStem(word.text), { c4Hold: false })
          continue
        }
        if (!isExactOnly(word.text) && ctx.frozen.includes(word.text)) {
          fixed(word.start, word.end, 'persisted-key', null, { c4Hold: false })
          continue
        }
        if (STRING_COUPLED_KEYS.has(word.text)) {
          fixed(word.start, word.end, 'string-coupled-key', null, { c4Hold: false })
          continue
        }
        const to = renameTokens(word.text)
        if (ctx.fileWords?.has(to) && to !== word.text) {
          fixed(word.start, word.end, 'collision', to, { c4Hold: false })
          continue
        }
        add({
          start: s,
          end: e,
          from: m[0],
          to: renameStem(m[0]),
          stage: 'c3',
          category: 'identifier'
        })
        continue
      }
      if (
        overlaps(frozen, s, e) ||
        isExactFrozen(text, seg, ctx) ||
        isFrozenPrefixPattern(text, seg, s, e, ctx)
      ) {
        fixed(s, e, 'persisted', null, {
          holdString: seg.kind === 'string' || seg.kind === 'template' ? body : envWord.text,
          why: 'persisted value in orca-persisted-names.ts',
          c4Hold: !isC5
        })
        continue
      }
      // Regexes that match renamed strings move with them (a lock prefix and its name pattern).
      if (seg.ctx === 'regex') {
        // `/^orca:/` may scan item ids: a regex holding a short frozen value (orca:, orca;, orcad) stays.
        if (ctx.frozen.some((v) => isExactOnly(v) && v.length === 5 && body.includes(v))) {
          fixed(s, e, 'persisted', null, {
            holdString: body,
            why: 'regex holding exact frozen prefix in orca-persisted-names.ts'
          })
          continue
        }
        const dual = dualCompatHoldFor(text, seg, s, e)
        if (dual) {
          fixed(s, e, dual.category, null, { holdString: body, why: dual.why })
          continue
        }
        const heldRule = segC4Holds.find((r) => s < r.end && e > r.start)
        if (heldRule) {
          fixed(heldRule.start, heldRule.end, heldRule.category, null, {
            holdString: body,
            why: heldRule.why
          })
          continue
        }
        const regexInner = body.slice(1, body.lastIndexOf('/'))
        const regexProse =
          m[0] === 'Orca' && isProse(regexInner, s - seg.start - 1, e - seg.start - 1)
        add({
          start: s,
          end: e,
          from: m[0],
          to: regexProse ? 'Agent Loft' : renameStem(m[0]),
          stage: 'c4',
          category: regexProse ? 'prose' : 'regex'
        })
        continue
      }
      const stage = isC5 ? 'c5' : 'c4'
      // Only rename string literals in C3 when they sit in a TypeScript type-key position
      // (Pick/Omit keys, PascalType['prop']) or spyOn(target, 'method'); runtime strings stay in C4.
      if (
        stage === 'c4' &&
        seg.kind === 'string' &&
        kind === 'script' &&
        /^[A-Za-z_$][\w$]*$/.test(body) &&
        !STRING_COUPLED_KEYS.has(body) &&
        isIdentifierStringContext(text, seg, typeKeys)
      ) {
        add({
          start: s,
          end: e,
          from: m[0],
          to: renameStem(m[0]),
          stage: 'c3',
          category: 'identifier-string'
        })
        continue
      }
      if (overlaps(propKeys, s, e) || overlaps(commentPropKeys, s, e)) {
        fixed(s, e, 'property-key', null, { c4Hold: false })
        continue
      }
      if (STRING_COUPLED_KEYS.has(envWord.text) && text[envWord.end] !== ':') {
        fixed(envWord.start, envWord.end, 'string-coupled-key', null, {
          why: 'string side of C3-held STRING_COUPLED_KEY',
          c4Hold: !isC5
        })
        continue
      }
      if (!isC5) {
        const c4Hold = matchC4Hold(text, seg, body, s, e, segC4Holds, ctx)
        if (c4Hold) {
          fixed(c4Hold.start, c4Hold.end, c4Hold.category, null, {
            holdString: c4Hold.holdString,
            why: c4Hold.why
          })
          continue
        }
      }
      if (
        m[0] === 'orca' &&
        SCHEMES.some((x) => text.startsWith(x, s) && !/[\w-]/.test(text[s + x.length] ?? ''))
      ) {
        fixed(s, e, 'url-scheme', null, {
          why: 'custom URL scheme held in C4',
          c4Hold: !isC5
        })
        continue
      }
      if (
        (seg.kind === 'string' || seg.kind === 'template') &&
        (body === 'orca' || body === 'Orca')
      ) {
        fixed(s, e, 'discriminant', null, { c4Hold: !isC5 })
        continue
      }
      if (m[0] === 'Orca' && isProse(text, s, e)) {
        add({ start: s, end: e, from: 'Orca', to: 'Agent Loft', stage, category: 'prose' })
        continue
      }
      if (m[0] === 'orca' && isProse(text, s, e)) {
        fixed(s, e, 'bare-orca', null, { c4Hold: !isC5 })
        continue
      }
      add({
        start: s,
        end: e,
        from: m[0],
        to: renameStem(m[0]),
        stage,
        category: seg.ctx === 'string' || seg.ctx === 'template' ? 'string' : seg.ctx
      })
    }
  }
  return matches.sort((a, b) => a.start - b.start)
}

function envHoldFor(word, envWord, isCode, isC5, isFrozen, ctx) {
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

function isExactFrozen(text, seg, ctx) {
  if (seg.kind !== 'string' && seg.kind !== 'template') {
    return false
  }
  const body = text.slice(seg.start, seg.end)
  return ctx.frozen.some((v) => isExactOnly(v) && body === v)
}

function wordAt(text, s, e) {
  let a = s
  let b = e
  while (a > 0 && /[\w$]/.test(text[a - 1])) {
    a--
  }
  while (b < text.length && /[\w$]/.test(text[b])) {
    b++
  }
  return { start: a, end: b, text: text.slice(a, b) }
}

/** Word characters only (`[A-Za-z0-9_]`), excluding shell sigils like `$`. */
function identWordAt(text, s, e) {
  let a = s
  let b = e
  while (a > 0 && /\w/.test(text[a - 1])) {
    a--
  }
  while (b < text.length && /\w/.test(text[b])) {
    b++
  }
  return { start: a, end: b, text: text.slice(a, b) }
}

/** Identifier-like words in the code of one file, for collision checks. */
export function codeWords(file, text) {
  const words = new Set()
  if (fileKind(file) !== 'script') {
    return words
  }
  for (const seg of segmentScript(text)) {
    if (seg.kind !== 'code') {
      continue
    }
    for (const m of text.slice(seg.start, seg.end).matchAll(/[A-Za-z_$][\w$]*/g)) {
      words.add(m[0])
    }
  }
  return words
}

export function applyMatches(text, matches, stage) {
  let out = ''
  let pos = 0
  for (const m of matches) {
    if (m.stage !== stage || m.to === null) {
      continue
    }
    out += text.slice(pos, m.start) + m.to
    pos = m.end
  }
  return out + text.slice(pos)
}
