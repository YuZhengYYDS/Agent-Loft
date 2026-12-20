// Just enough TypeScript reading for the feature inventory: comments, brackets, literals, keys.

// Removes comments while keeping string and template literals intact.
export function stripComments(source) {
  let out = ''
  let i = 0
  const n = source.length
  while (i < n) {
    const c = source[i]
    const next = source[i + 1]
    if (c === '/' && next === '/') {
      while (i < n && source[i] !== '\n') {
        i++
      }
      continue
    }
    if (c === '/' && next === '*') {
      i += 2
      while (i < n && !(source[i] === '*' && source[i + 1] === '/')) {
        i++
      }
      i += 2
      continue
    }
    if (c === "'" || c === '"' || c === '`') {
      const start = i++
      while (i < n && source[i] !== c) {
        if (source[i] === '\\') {
          i++
        }
        if (c !== '`' && source[i] === '\n') {
          break
        }
        i++
      }
      i++
      out += source.slice(start, i)
      continue
    }
    out += c
    i++
  }
  return out
}

// Returns the text between the bracket at `open` and its match.
export function balanced(text, open) {
  const pairs = { '[': ']', '{': '}', '(': ')' }
  const stack = []
  for (let i = open; i < text.length; i++) {
    const c = text[i]
    if (c === "'" || c === '"' || c === '`') {
      i++
      while (i < text.length && text[i] !== c) {
        if (text[i] === '\\') {
          i++
        }
        i++
      }
      continue
    }
    if (pairs[c]) {
      stack.push(pairs[c])
    } else if (c === stack.at(-1)) {
      stack.pop()
      if (stack.length === 0) {
        return text.slice(open + 1, i)
      }
    }
  }
  return text.slice(open + 1)
}

export const stringLiterals = (text) =>
  [...text.matchAll(/'([^'\\\n]*)'|"([^"\\\n]*)"/g)].map((m) => m[1] ?? m[2])

// Top-level `key:` entries of an object literal body.
export function topLevelEntries(body) {
  const entries = []
  let depth = 0
  let start = 0
  for (let i = 0; i <= body.length; i++) {
    const c = body[i]
    if (c === "'" || c === '"' || c === '`') {
      i++
      while (i < body.length && body[i] !== c) {
        if (body[i] === '\\') {
          i++
        }
        i++
      }
      continue
    }
    if (c === '{' || c === '[' || c === '(') {
      depth++
    } else if (c === '}' || c === ']' || c === ')') {
      depth--
    } else if ((c === ',' && depth === 0) || i === body.length) {
      const part = body.slice(start, i).trim()
      start = i + 1
      const m = /^(?:get\s+)?['"]?([A-Za-z_$][\w$-]*)['"]?\??\s*(?::|\(\))\s*([\s\S]*)$/.exec(part)
      if (m) {
        entries.push({ key: m[1], value: m[2].replace(/\s+/g, ' ').trim() })
      } else if (/^[A-Za-z_$][\w$]*$/.test(part)) {
        entries.push({ key: part, value: part })
      }
    }
  }
  return entries
}

// Property names declared at the top level of an object type body.
export function typeKeys(body) {
  const keys = []
  let depth = 0
  for (const line of body.split('\n')) {
    const m = depth === 0 && /^\s*(?:readonly\s+)?['"]?([A-Za-z_$][\w$-]*)['"]?\??\s*:/.exec(line)
    if (m) {
      keys.push(m[1])
    }
    for (const c of line.replace(/=>|'[^']*'|"[^"]*"|`[^`]*`/g, '')) {
      if (c === '{' || c === '[' || c === '(' || c === '<') {
        depth++
      } else if (c === '}' || c === ']' || c === ')' || c === '>') {
        depth--
      }
    }
    if (depth < 0) {
      depth = 0
    }
  }
  return keys
}
