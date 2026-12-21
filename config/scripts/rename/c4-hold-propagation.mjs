// Tree-wide C4 hold propagation and consistency reporting.
// If any occurrence of a non-bare token is held anywhere in the tree (by property-key, frozen/persisted,
// regex hold, shell-var, STRING_COUPLED_KEYS, dual-compat, etc.), every C4 occurrence of that exact token
// (or of a glob/prefix matched by a held token) is held too so C4 never splits a token across files.
import { STEM_RE } from './rename-rules.mjs'

const BARE_PROSE_STEM_RE = /^(?:orca|Orca|ORCA)$/

// Non-C4-propagation hold categories: excluded/native paths, unchanged imports, and manual-review
// categories that do not represent an authoritative runtime hold on a compound token.
const PROPAGATION_IGNORED_CATEGORIES = new Set([
  'excluded',
  'native',
  'import-unchanged',
  'specifier-unresolved',
  'bare-identifier',
  'bare-orca',
  'discriminant',
  'collision'
])

function isEscapedChar(text, idx) {
  if (idx <= 0) {
    return false
  }
  let backslashes = 0
  for (let k = idx - 1; k >= 0 && text[k] === '\\'; k--) {
    backslashes++
  }
  return backslashes % 2 === 1
}

/**
 * Extracts the whole stem-containing token run covering `[s, e]` in `text`:
 * `[A-Za-z0-9_-]` runs plus colon-namespaced segments (`orcaProfiles:list`, `orca:bots-changed`,
 * `orca:1800...`) when `:` is immediately followed by `[A-Za-z0-9]` (excluding `{ __orcaCancelled: true }`,
 * `${__orca_var:-}`, and `scheme://`). Stops before backslash-escaped chars such as `\b` in `/\bOrca\b/`.
 */
export function tokenAt(text, s, e) {
  let a = s
  let b = e
  while (a > 0) {
    const ch = text[a - 1]
    if (/[A-Za-z0-9_-]/.test(ch)) {
      if (isEscapedChar(text, a - 1)) {
        break
      }
      a--
    } else {
      break
    }
  }
  while (b < text.length) {
    const ch = text[b]
    if (/[A-Za-z0-9_-]/.test(ch)) {
      b++
    } else if (ch === ':' && b + 1 < text.length && /[A-Za-z0-9]/.test(text[b + 1])) {
      b++
    } else {
      break
    }
  }
  return { start: a, end: b, text: text.slice(a, b) }
}

/** Extracts all distinct stem-containing token runs covered by a single match `m`. */
export function tokensOfMatch(text, m) {
  const slice = text.slice(m.start, m.end)
  const out = []
  const seen = new Set()
  STEM_RE.lastIndex = 0
  for (const hit of slice.matchAll(STEM_RE)) {
    const tok = tokenAt(text, m.start + hit.index, m.start + hit.index + hit[0].length)
    const key = `${tok.start}:${tok.end}`
    if (!seen.has(key)) {
      seen.add(key)
      out.push(tok)
    }
  }
  if (out.length === 0) {
    out.push(tokenAt(text, m.start, m.end))
  }
  return out
}

function lineNumberAt(text, index) {
  let line = 1
  for (let i = 0; i < index; i++) {
    if (text.charCodeAt(i) === 10) {
      line++
    }
  }
  return line
}

function isGlobOrPrefix(text, tok) {
  const isGlob = text[tok.end] === '*'
  const isPrefix = tok.text.endsWith('-') || tok.text.endsWith('_')
  return { isGlob, isPrefix }
}

function findHeldPrefixMatch(tokText, isGlob, heldTokens) {
  for (const h of heldTokens.keys()) {
    if (
      h.startsWith(tokText) &&
      (isGlob ? h.length >= tokText.length : h.length > tokText.length)
    ) {
      return h
    }
  }
  return null
}

/** Maps HAST/DOM `data-orca-foo` ↔ camelCase `dataOrcaFoo` so attribute/property pairs never split. */
function hastDataAlias(tok) {
  if (/^data-[a-z0-9-]+$/.test(tok)) {
    return tok.replace(/-([a-z0-9])/g, (_, ch) => ch.toUpperCase())
  }
  if (/^data(?:[A-Z][a-z0-9]*)+$/.test(tok)) {
    return tok.replace(/[A-Z]/g, (ch) => `-${ch.toLowerCase()}`)
  }
  return null
}

function recordHeldToken(held, tokText, category, loc) {
  let addedNew = false
  for (const candidate of [tokText, hastDataAlias(tokText)]) {
    if (!candidate || BARE_PROSE_STEM_RE.test(candidate)) {
      continue
    }
    let entry = held.get(candidate)
    if (!entry) {
      entry = { categories: new Set(), samples: [], count: 0 }
      held.set(candidate, entry)
      addedNew = true
    }
    entry.categories.add(category)
    entry.count++
    if (loc && entry.samples.length < 5 && !entry.samples.includes(loc)) {
      entry.samples.push(loc)
    }
  }
  return addedNew
}

/** Collects all non-bare held tokens (with source categories and sample locations) across `analyzed`. */
export function collectHeldTokens(ctx, analyzed, extraHeldTokens = null) {
  const held = new Map()
  if (extraHeldTokens) {
    for (const [tok, info] of extraHeldTokens) {
      held.set(tok, {
        categories: new Set(info.categories),
        samples: [...info.samples],
        count: info.count
      })
    }
  }
  for (const [file, matches] of analyzed) {
    const text = ctx.texts.get(file)
    if (!text) {
      continue
    }
    for (const m of matches) {
      if (m.stage !== null || PROPAGATION_IGNORED_CATEGORIES.has(m.category)) {
        continue
      }
      for (const tok of tokensOfMatch(text, m)) {
        if (BARE_PROSE_STEM_RE.test(tok.text)) {
          continue
        }
        recordHeldToken(held, tok.text, m.category, `${file}:${lineNumberAt(text, m.start)}`)
      }
    }
  }
  return held
}

/**
 * Propagates holds across `analyzed` (mutating demoted C4 matches in place) until fixpoint.
 * Returns the final held-token map.
 */
export function propagateC4Holds(ctx, analyzed, extraHeldTokens = null) {
  const held = collectHeldTokens(ctx, analyzed, extraHeldTokens)
  let changed = true
  while (changed) {
    changed = false
    for (const [file, matches] of analyzed) {
      const text = ctx.texts.get(file)
      if (!text) {
        continue
      }
      for (let i = 0; i < matches.length; i++) {
        const m = matches[i]
        if (m.stage !== 'c4') {
          continue
        }
        const toks = tokensOfMatch(text, m)
        let reason = null
        let holdToken = null
        for (const tok of toks) {
          if (BARE_PROSE_STEM_RE.test(tok.text)) {
            continue
          }
          const exact = held.get(tok.text)
          if (exact) {
            const cats = [...exact.categories].sort().join(', ')
            const sample = exact.samples[0] ? ` (e.g. ${exact.samples[0]})` : ''
            reason = `propagated hold: token "${tok.text}" held by ${cats}${sample}`
            holdToken = tok.text
            break
          }
          const { isGlob, isPrefix } = isGlobOrPrefix(text, tok)
          if (isGlob || isPrefix) {
            const matched = findHeldPrefixMatch(tok.text, isGlob, held)
            if (matched) {
              const display = isGlob ? `${tok.text}*` : tok.text
              reason = `propagated hold: ${isGlob ? 'glob' : 'prefix'} "${display}" matches held token "${matched}"`
              holdToken = display
              break
            }
          }
        }
        if (!reason) {
          continue
        }
        matches[i] = {
          ...m,
          to: null,
          stage: null,
          category: 'propagated-hold',
          holdString: holdToken,
          why: reason,
          c4Hold: true
        }
        const loc = `${file}:${lineNumberAt(text, m.start)}`
        for (const tok of toks) {
          if (BARE_PROSE_STEM_RE.test(tok.text)) {
            continue
          }
          if (recordHeldToken(held, tok.text, 'propagated-hold', loc)) {
            changed = true
          }
        }
      }
    }
  }
  return held
}

/**
 * Consistency report: lists every non-bare token that is renamed by C4 in some places while held
 * (directly or as a glob/prefix target) elsewhere in the tree. Must be empty (`count === 0`) after
 * hold propagation.
 */
export function buildC4ConsistencyReport(ctx, analyzed) {
  const held = collectHeldTokens(ctx, analyzed)
  const conflictMap = new Map()
  for (const [file, matches] of analyzed) {
    const text = ctx.texts.get(file)
    if (!text) {
      continue
    }
    for (const m of matches) {
      if (m.stage !== 'c4') {
        continue
      }
      for (const tok of tokensOfMatch(text, m)) {
        if (BARE_PROSE_STEM_RE.test(tok.text)) {
          continue
        }
        let kind = null
        let matchedHeldToken = null
        let heldInfo = held.get(tok.text)
        if (heldInfo) {
          kind = 'exact'
          matchedHeldToken = tok.text
        } else {
          const { isGlob, isPrefix } = isGlobOrPrefix(text, tok)
          if (isGlob || isPrefix) {
            const hit = findHeldPrefixMatch(tok.text, isGlob, held)
            if (hit) {
              kind = isGlob ? 'glob' : 'prefix'
              matchedHeldToken = hit
              heldInfo = held.get(hit)
            }
          }
        }
        if (!kind || !heldInfo) {
          continue
        }
        const key = `${kind}:${tok.text}:${matchedHeldToken}`
        let entry = conflictMap.get(key)
        if (!entry) {
          entry = {
            token: kind === 'glob' ? `${tok.text}*` : tok.text,
            kind,
            matchedHeldToken,
            c4Count: 0,
            heldCount: heldInfo.count,
            heldCategories: [...heldInfo.categories].sort(),
            c4Samples: [],
            heldSamples: [...heldInfo.samples]
          }
          conflictMap.set(key, entry)
        }
        entry.c4Count++
        if (entry.c4Samples.length < 5) {
          const loc = `${file}:${lineNumberAt(text, m.start)}`
          if (!entry.c4Samples.includes(loc)) {
            entry.c4Samples.push(loc)
          }
        }
      }
    }
  }
  const conflicts = [...conflictMap.values()].sort(
    (a, b) => b.c4Count - a.c4Count || a.token.localeCompare(b.token)
  )
  return { count: conflicts.length, conflicts }
}
