// Per-file matching for orca-to-loft.mjs: finds every Orca match and the stage that renames it.
import {
  C1_ONLY,
  KEEP_PATTERNS,
  PLUGIN_SDK_PATTERNS,
  SCHEMES,
  STEM_RE,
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

function isProse(text, s, e) {
  const before = text[s - 1] ?? ' '
  let end = e
  if (text[end] === "'" && text[end + 1] === 's') {
    end += 2
  }
  const after = text[end] ?? ' '
  const edge = /[\s"'`([*_>“”]/
  const tail = /[\s"'`)\]*_<“”]/
  if (!edge.test(before)) {
    return false
  }
  // Punctuation ends a word only before a space or the end: `orca:bots` and `orca.json` are names.
  if (/[.,;:!?]/.test(after)) {
    return /[\s"'`)\]]/.test(text[end + 1] ?? ' ')
  }
  return tail.test(after)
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
  const matches = []
  const taken = []
  const add = (m) => {
    if (overlaps(taken, m.start, m.end)) {
      return
    }
    taken.push([m.start, m.end])
    matches.push(m)
  }
  const fixed = (start, end, category, to = null) =>
    add({ start, end, from: text.slice(start, end), to, stage: null, category })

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

    STEM_RE.lastIndex = 0
    for (const m of body.matchAll(STEM_RE)) {
      const s = seg.start + m.index
      const e = s + m[0].length
      if (overlaps(keep, s, e)) {
        fixed(s, e, 'keep')
        continue
      }
      if (overlaps(seg.ctx === 'code' ? sdkCode : sdk, s, e)) {
        fixed(s, e, 'plugin-sdk')
        continue
      }
      const word = wordAt(text, s, e)
      if (word.text.startsWith('ORCA_') && (ctx.envNames.has(word.text) || word.text === 'ORCA_')) {
        fixed(word.start, word.end, 'env', `AGENT_LOFT_${word.text.slice(5)}`)
        continue
      }
      if (seg.ctx === 'code') {
        // A bare `orca`/`orcad` is a manifest key, a record key or the plugin global as often as a variable.
        if (/^(?:orca|Orca|orcad|Orcad)$/.test(word.text)) {
          fixed(word.start, word.end, 'bare-identifier', renameStem(word.text))
          continue
        }
        if (!isExactOnly(word.text) && ctx.frozen.includes(word.text)) {
          fixed(word.start, word.end, 'persisted-key')
          continue
        }
        const to = renameTokens(word.text)
        if (ctx.fileWords?.has(to) && to !== word.text) {
          fixed(word.start, word.end, 'collision', to)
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
      if (overlaps(frozen, s, e) || isExactFrozen(text, seg, ctx)) {
        fixed(s, e, 'persisted')
        continue
      }
      // Regexes that match renamed strings move with them (a lock prefix and its name pattern).
      if (seg.ctx === 'regex') {
        // `/^orca:/` may scan item ids: a regex holding a short frozen value (orca:, orca;, orcad) stays.
        if (ctx.frozen.some((v) => isExactOnly(v) && v.length === 5 && body.includes(v))) {
          fixed(s, e, 'persisted')
          continue
        }
        add({ start: s, end: e, from: m[0], to: renameStem(m[0]), stage: 'c4', category: 'regex' })
        continue
      }
      const stage = seg.ctx === 'comment' || seg.ctx === 'doc' ? 'c5' : 'c4'
      // A string that is exactly an identifier names a property or a union member (Pick<T, 'orcaX'>,
      // Record keys): it moves with the identifiers in C3.
      if (
        stage === 'c4' &&
        seg.kind === 'string' &&
        fileKind(file) === 'script' &&
        /^[A-Za-z_$][\w$]*$/.test(body)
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
      if (
        m[0] === 'orca' &&
        SCHEMES.some((x) => text.startsWith(x, s) && !/[\w-]/.test(text[s + x.length] ?? ''))
      ) {
        add({ start: s, end: s + 4, from: 'orca', to: 'agent-loft', stage, category: 'scheme' })
        continue
      }
      if (
        (seg.kind === 'string' || seg.kind === 'template') &&
        (body === 'orca' || body === 'Orca')
      ) {
        fixed(s, e, 'discriminant')
        continue
      }
      if (m[0] === 'Orca' && isProse(text, s, e)) {
        add({ start: s, end: e, from: 'Orca', to: 'Agent Loft', stage, category: 'prose' })
        continue
      }
      if (m[0] === 'orca' && isProse(text, s, e)) {
        fixed(s, e, 'bare-orca')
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
