// Finds property-position ranges inside Markdown docs and comments so C5 leaves them untouched.
import { findPropertyKeyRanges } from './property-positions.mjs'

const JS_LIKE_FENCE_LANGS = new Set([
  '',
  ...'js jsx javascript mjs cjs ts tsx typescript mts cts'.split(' ')
])
const JSON_FENCE_LANGS = new Set('json jsonc json5'.split(' '))

function shiftRanges(ranges, offset, out) {
  for (const [a, b] of ranges) {
    out.push([a + offset, b + offset])
  }
}

/** Property-position ranges inside Markdown docs (fenced code blocks and inline backtick spans). */
export function findDocPropertyKeyRanges(text) {
  const out = []
  const fencedSpans = []
  for (const m of text.matchAll(/^(`{3,}|~{3,})([^\n]*)\n([\s\S]*?)^\1[ \t]*$/gm)) {
    const start = m.index
    fencedSpans.push([start, start + m[0].length])
    const lang = m[2].trim().split(/\s+/)[0].toLowerCase()
    const bodyOffset = start + m[1].length + m[2].length + 1
    if (JSON_FENCE_LANGS.has(lang)) {
      shiftRanges(findPropertyKeyRanges(m[3], true), bodyOffset, out)
    } else if (JS_LIKE_FENCE_LANGS.has(lang)) {
      shiftRanges(findPropertyKeyRanges(m[3], false), bodyOffset, out)
    }
  }
  const inFence = (pos) => fencedSpans.some(([a, b]) => pos >= a && pos < b)
  for (const m of text.matchAll(/`([^`\n]+)`/g)) {
    if (!inFence(m.index) && /[.[{]/.test(m[1])) {
      shiftRanges(findPropertyKeyRanges(m[1], false), m.index + 1, out)
    }
  }
  return out
}

/** Property-position ranges inside a comment segment (inline code spans and unambiguous JS/TS property syntax). */
export function findCommentPropertyKeyRanges(text, baseOffset = 0) {
  const out = []
  const inlineSpans = []
  for (const m of text.matchAll(/`([^`\n]+)`/g)) {
    inlineSpans.push([m.index, m.index + m[0].length])
    if (/[.[{]/.test(m[1])) {
      shiftRanges(findPropertyKeyRanges(m[1], false), baseOffset + m.index + 1, out)
    }
  }
  const inInline = (pos) => inlineSpans.some(([a, b]) => pos >= a && pos < b)

  for (const m of text.matchAll(/(?<=[A-Za-z0-9_$)\]])\??\.([A-Za-z_$#][\w$]*)/g)) {
    const nameStart = m.index + m[0].length - m[1].length
    if (!inInline(nameStart)) {
      out.push([baseOffset + nameStart, baseOffset + nameStart + m[1].length])
    }
  }
  for (const m of text.matchAll(/(?<=[A-Za-z0-9_$)\]])(?:\?\.)?\[\s*(['"`])([^'"`\n]+)\1\s*\]/g)) {
    const innerStart = m.index + m[0].indexOf(m[1]) + 1
    if (!inInline(innerStart)) {
      out.push([baseOffset + innerStart, baseOffset + innerStart + m[2].length])
    }
  }

  let i = 0
  while (i < text.length) {
    if (text[i] === '{' && !inInline(i)) {
      let depth = 1
      let j = i + 1
      while (j < text.length && depth > 0) {
        if (text[j] === '{' || text[j] === '}') {
          depth += text[j] === '{' ? 1 : -1
        }
        j++
      }
      if (depth === 0) {
        const lineStart = text.lastIndexOf('\n', i) + 1
        const sliceStart = Math.max(lineStart, i - 60)
        const snippet = text
          .slice(sliceStart, j)
          .replace(/^[ \t]*(?:\/\/|\/?\*+)/, (s) => ' '.repeat(s.length))
        shiftRanges(findPropertyKeyRanges(snippet, false), baseOffset + sliceStart, out)
        i = j
        continue
      }
    }
    i++
  }
  return out
}
