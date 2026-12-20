// Splits JavaScript/TypeScript/JSON text into code, string, template, regex and comment segments.
// Heuristic like the feature inventory's reader: quotes end at a newline so JSX text cannot swallow a file.

const REGEX_AFTER_WORD = new Set([
  'return',
  'typeof',
  'case',
  'do',
  'else',
  'in',
  'of',
  'new',
  'delete',
  'void',
  'throw',
  'instanceof',
  'yield',
  'await'
])

// A module specifier string follows one of these (import/export/require/mocks/ambient modules).
const SPECIFIER_BEFORE =
  /(?:\bfrom|\bimport|\brequire\s*\(|\bimport\s*\(|\b(?:mock|doMock|unmock|importActual|importMock)\s*\(|\bresolve\s*\(|\bdeclare\s+module)\s*$/

function regexAllowed(code) {
  const trimmed = code.replace(/\s+$/, '')
  if (trimmed === '') {
    return true
  }
  const last = trimmed.at(-1)
  if (/[\w$]/.test(last)) {
    const word = /[\w$]+$/.exec(trimmed)[0]
    return REGEX_AFTER_WORD.has(word)
  }
  return !/[)\]}'"`]/.test(last)
}

/**
 * @returns {{kind: 'code'|'string'|'template'|'regex'|'comment', start: number, end: number, specifier?: boolean}[]}
 * `start`/`end` bound the text inside the quotes for strings and template chunks.
 */
export function segmentScript(text) {
  const segments = []
  const braces = [] // one entry per open `{`: true when it opened a template `${`
  let codeStart = 0
  let i = 0
  const n = text.length
  const pushCode = (end) => {
    if (end > codeStart) {
      segments.push({ kind: 'code', start: codeStart, end })
    }
  }
  const readTemplate = () => {
    // i is just after the backtick or the `}` that closed `${`
    const start = i
    while (i < n) {
      const c = text[i]
      if (c === '\\') {
        i += 2
        continue
      }
      if (c === '`') {
        segments.push({ kind: 'template', start, end: i })
        i++
        return
      }
      if (c === '$' && text[i + 1] === '{') {
        segments.push({ kind: 'template', start, end: i })
        i += 2
        braces.push(true)
        return
      }
      i++
    }
    segments.push({ kind: 'template', start, end: n })
  }
  while (i < n) {
    const c = text[i]
    const next = text[i + 1]
    if (c === '/' && next === '/') {
      pushCode(i)
      const start = i
      while (i < n && text[i] !== '\n') {
        i++
      }
      segments.push({ kind: 'comment', start, end: i })
      codeStart = i
      continue
    }
    if (c === '/' && next === '*') {
      pushCode(i)
      const start = i
      const close = text.indexOf('*/', i + 2)
      i = close === -1 ? n : close + 2
      segments.push({ kind: 'comment', start, end: i })
      codeStart = i
      continue
    }
    if (c === "'" || c === '"') {
      pushCode(i)
      const start = ++i
      while (i < n && text[i] !== c && text[i] !== '\n') {
        i += text[i] === '\\' ? 2 : 1
      }
      const specifier = SPECIFIER_BEFORE.test(text.slice(Math.max(0, start - 81), start - 1))
      segments.push({ kind: 'string', start, end: Math.min(i, n), specifier })
      i++
      codeStart = i
      continue
    }
    if (c === '`') {
      pushCode(i)
      i++
      readTemplate()
      codeStart = i
      continue
    }
    if (c === '{') {
      braces.push(false)
      i++
      continue
    }
    if (c === '}') {
      const template = braces.pop()
      if (template) {
        pushCode(i)
        i++
        readTemplate()
        codeStart = i
        continue
      }
      i++
      continue
    }
    if (c === '/' && regexAllowed(text.slice(Math.max(0, i - 40), i))) {
      // Regex literal: scan to the closing slash outside a character class.
      let j = i + 1
      let cls = false
      let ok = false
      while (j < n && text[j] !== '\n') {
        const d = text[j]
        if (d === '\\') {
          j += 2
          continue
        }
        if (d === '[') {
          cls = true
        } else if (d === ']') {
          cls = false
        } else if (d === '/' && !cls) {
          ok = true
          break
        }
        j++
      }
      if (ok) {
        pushCode(i)
        j++
        while (j < n && /[a-z]/i.test(text[j])) {
          j++
        }
        segments.push({ kind: 'regex', start: i, end: j })
        i = j
        codeStart = i
        continue
      }
    }
    i++
  }
  pushCode(n)
  return segments
}
