// Finds JS/TS/JSON property-position byte ranges so C4 and C5 never rewrite property keys or member accesses.
import { segmentScript } from './js-segments.mjs'

const wordSet = (s) => new Set(s.split(' '))

// Keywords that take an expression after them: a following `[` is an array literal, not element access.
const EXPR_PREFIX_KEYWORDS = wordSet(
  'return yield await typeof void delete throw case in of instanceof new else do export default as satisfies extends implements const let var from import type interface class function async static readonly public private protected get set declare abstract override'
)
const MEMBER_MODIFIERS = wordSet(
  'readonly public private protected static abstract override declare accessor async get set'
)
const PARAM_PROP_MODIFIERS = wordSet('public private protected readonly')
const BLOCK_KEYWORDS = wordSet(
  'if else for while do try catch finally switch function namespace module'
)
const OBJECT_BEFORE_PUNCT = wordSet('= ( [ , ? && || ?? & | !')
const OBJECT_BEFORE_KEYWORDS = wordSet(
  'return yield await throw default export typeof void as satisfies const let var in of'
)
const JSX_BEFORE_LT_KEYWORDS = wordSet(
  'return yield await throw case default export else do typeof void new in of'
)
const TYPE_DECL_STOP_KEYWORDS = wordSet(
  'const let var function class interface export import return if for while switch try do throw'
)
const CONTINUATION_OPS = wordSet(': ?: !: = | & ? && || ?? =>')
const MULTI_CHAR_OPS = '=== !== ... ?. => ?: !: == != <= >= && || ?? :: ++ --'.split(' ')

function tokenize(text) {
  const tokens = []
  let sawNewline = false
  for (const seg of segmentScript(text)) {
    if (seg.kind === 'comment') {
      if (text.slice(seg.start, seg.end).includes('\n')) {
        sawNewline = true
      }
      continue
    }
    if (seg.kind === 'string' || seg.kind === 'template') {
      const isStr = seg.kind === 'string' || (text[seg.start - 1] === '`' && text[seg.end] === '`')
      tokens.push({
        kind: isStr ? 'string' : 'template',
        value: text.slice(seg.start, seg.end),
        start: Math.max(0, seg.start - 1),
        end: Math.min(text.length, seg.end + 1),
        innerStart: seg.start,
        innerEnd: seg.end,
        newlineBefore: sawNewline
      })
      sawNewline = false
      continue
    }
    if (seg.kind === 'regex') {
      tokens.push({
        kind: 'regex',
        value: text.slice(seg.start, seg.end),
        start: seg.start,
        end: seg.end,
        newlineBefore: sawNewline
      })
      sawNewline = false
      continue
    }
    let i = seg.start
    while (i < seg.end) {
      const c = text[i]
      if (c === '\n') {
        sawNewline = true
        i++
        continue
      }
      if (c === ' ' || c === '\t' || c === '\r') {
        i++
        continue
      }
      if (/[A-Za-z_$#]/.test(c)) {
        const start = i
        i++
        while (i < seg.end && /[\w$]/.test(text[i])) {
          i++
        }
        tokens.push({
          kind: 'ident',
          value: text.slice(start, i),
          start,
          end: i,
          newlineBefore: sawNewline
        })
        sawNewline = false
        continue
      }
      if (/\d/.test(c)) {
        const start = i
        i++
        while (i < seg.end && /[\w.]/.test(text[i])) {
          i++
        }
        tokens.push({
          kind: 'number',
          value: text.slice(start, i),
          start,
          end: i,
          newlineBefore: sawNewline
        })
        sawNewline = false
        continue
      }
      const matched = MULTI_CHAR_OPS.find(
        (op) => text.startsWith(op, i) && i + op.length <= seg.end
      )
      const val = matched ?? c
      tokens.push({
        kind: 'punct',
        value: val,
        start: i,
        end: i + val.length,
        newlineBefore: sawNewline
      })
      i += val.length
      sawNewline = false
    }
  }
  return tokens
}

function canIndexPrev(prev) {
  if (!prev) {
    return false
  }
  if (prev.kind === 'punct') {
    return prev.value === '?.' || prev.value === ')' || prev.value === ']' || prev.value === '>'
  }
  return prev.kind === 'ident' && !EXPR_PREFIX_KEYWORDS.has(prev.value)
}

function isPropertyScope(kind) {
  return (
    kind === 'object' ||
    kind === 'destructuring' ||
    kind === 'interface' ||
    kind === 'type-literal' ||
    kind === 'class'
  )
}

function isSwitchCaseColon(tokens, i, parent) {
  if (parent?.kind !== 'block' || parent.paren !== 0 || parent.bracket !== 0) {
    return false
  }
  const before = tokens[i - 2]
  if (before?.kind === 'ident' && before.value === 'default') {
    return true
  }
  for (let k = i - 2; k >= 0 && k >= i - 16; k--) {
    const t = tokens[k]
    if (t.kind === 'punct' && (t.value === ';' || t.value === '{' || t.value === '}')) {
      return false
    }
    if (t.kind === 'ident' && t.value === 'case') {
      return true
    }
  }
  return false
}

function isJsxAttrBrace(tokens, i) {
  if (tokens[i - 1]?.kind !== 'punct' || tokens[i - 1].value !== '=') {
    return false
  }
  if (tokens[i - 2]?.kind !== 'ident') {
    return false
  }
  let k = i - 2
  while (k >= 0) {
    const t = tokens[k]
    if (t.kind === 'ident' || t.kind === 'string') {
      if (t.kind === 'ident' && TYPE_DECL_STOP_KEYWORDS.has(t.value)) {
        return false
      }
      k--
      continue
    }
    if (t.kind === 'punct') {
      if (t.value === '=' || t.value === '-' || t.value === ':' || t.value === '.') {
        k--
        continue
      }
      if (t.value === '}') {
        let depth = 1
        k--
        while (k >= 0 && depth > 0) {
          if (tokens[k].kind === 'punct') {
            if (tokens[k].value === '}') {
              depth++
            } else if (tokens[k].value === '{') {
              depth--
            }
          }
          k--
        }
        if (depth !== 0) {
          return false
        }
        continue
      }
      if (t.value === '<') {
        if (tokens[k + 1]?.kind !== 'ident') {
          return false
        }
        const before = tokens[k - 1]
        if (!before) {
          return true
        }
        if (before.kind === 'punct') {
          return before.value !== ')' && before.value !== ']'
        }
        return before.kind === 'ident' && JSX_BEFORE_LT_KEYWORDS.has(before.value)
      }
    }
    return false
  }
  return false
}

function classifyBrace(tokens, i, stack, pendingDecl) {
  if (pendingDecl) {
    return pendingDecl
  }
  const parent = stack.at(-1)
  const prev = tokens[i - 1]
  if (!prev) {
    return 'object'
  }
  if (prev.kind === 'ident') {
    if (prev.value === 'const' || prev.value === 'let' || prev.value === 'var') {
      return 'destructuring'
    }
    if (BLOCK_KEYWORDS.has(prev.value)) {
      return 'block'
    }
    return OBJECT_BEFORE_KEYWORDS.has(prev.value) ? 'object' : 'block'
  }
  if (prev.kind === 'punct') {
    if (prev.value === '{' && parent?.kind === 'jsx-expr') {
      return 'object'
    }
    if (prev.value === '=' && parent?.kind !== 'class' && isJsxAttrBrace(tokens, i)) {
      return 'jsx-expr'
    }
    if (prev.value === ':') {
      if (isSwitchCaseColon(tokens, i, parent)) {
        return 'block'
      }
      return parent?.kind === 'interface' || parent?.kind === 'type-literal'
        ? 'type-literal'
        : 'object'
    }
    if (prev.value === '=>') {
      return parent?.kind === 'interface' || parent?.kind === 'type-literal'
        ? 'type-literal'
        : 'block'
    }
    if (prev.value === ')' || prev.value === '}') {
      return 'block'
    }
    if (OBJECT_BEFORE_PUNCT.has(prev.value)) {
      return 'object'
    }
  }
  return 'block'
}

function collectTypeUtilityKeyRanges(tokens, push) {
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i]
    if (
      tok.kind !== 'ident' ||
      (tok.value !== 'Pick' && tok.value !== 'Omit' && tok.value !== 'Record') ||
      tokens[i + 1]?.kind !== 'punct' ||
      tokens[i + 1].value !== '<'
    ) {
      continue
    }
    const wantArg = tok.value === 'Record' ? 0 : 1
    let depth = 1
    let paren = 0
    let bracket = 0
    let brace = 0
    let argIdx = 0
    for (let j = i + 2; j < tokens.length && depth > 0; j++) {
      const t = tokens[j]
      if (t.kind === 'punct') {
        const v = t.value
        if (v === '(' || v === ')') {
          paren += v === '(' ? 1 : -1
        } else if (v === '[' || v === ']') {
          bracket += v === '[' ? 1 : -1
        } else if (v === '{' || v === '}') {
          brace += v === '{' ? 1 : -1
        } else if (paren === 0 && bracket === 0 && brace === 0) {
          if (v === '<' || v === '>') {
            depth += v === '<' ? 1 : -1
          } else if (v === ',' && depth === 1) {
            argIdx++
          }
        }
      } else if (t.kind === 'string' && depth === 1 && argIdx === wantArg) {
        push(t.innerStart, t.innerEnd)
      }
    }
  }
}

/**
 * Returns `{ start, end, shorthand }` entries (inner text for string literals) of every
 * property-position identifier or string literal in JS/TS or JSON source.
 * `shorthand` is true for object-literal / destructuring shorthand identifiers (`{ orcaY }`,
 * `const { orcaY } = obj`, `const { orcaY = 1 } = obj`).
 */
export function findPropertyKeyEntries(text, isJson = false) {
  const tokens = tokenize(text)
  const entries = []
  const seen = new Set()
  const push = (s, e, shorthand = false) => {
    if (e > s) {
      const k = `${s}:${e}`
      if (!seen.has(k)) {
        seen.add(k)
        entries.push({ start: s, end: e, shorthand })
      }
    }
  }

  if (isJson) {
    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i]
      if (tok.kind === 'string' && tokens[i + 1]?.kind === 'punct' && tokens[i + 1].value === ':') {
        push(tok.innerStart, tok.innerEnd)
      }
    }
    return entries
  }

  collectTypeUtilityKeyRanges(tokens, (s, e) => push(s, e, false))

  const stack = []
  let pendingDecl = null
  let pendingParenDepth = 0
  let inConstructorParams = false
  let constructorParenDepth = 0

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i]
    const prev = tokens[i - 1]
    const next = tokens[i + 1]
    const frame = stack.at(-1)

    // 1. Member access: `x.prop`, `x?.prop` (never `...spread`).
    if (
      tok.kind === 'ident' &&
      prev?.kind === 'punct' &&
      (prev.value === '.' || prev.value === '?.')
    ) {
      push(tok.start, tok.end)
    }

    // 2. Bracket element / indexed-access: `x['prop']`, `x?.['prop']`, `Type['prop']`.
    if (
      tok.kind === 'string' &&
      prev?.kind === 'punct' &&
      prev.value === '[' &&
      next?.kind === 'punct' &&
      next.value === ']' &&
      canIndexPrev(tokens[i - 2])
    ) {
      push(tok.innerStart, tok.innerEnd)
    }

    // 3. Constructor parameter properties inside class scopes.
    if (inConstructorParams) {
      if (tok.kind === 'punct' && tok.value === '(') {
        constructorParenDepth++
      } else if (tok.kind === 'punct' && tok.value === ')') {
        constructorParenDepth--
        if (constructorParenDepth <= 0) {
          inConstructorParams = false
        }
      } else if (
        constructorParenDepth === 1 &&
        tok.kind === 'ident' &&
        prev?.kind === 'ident' &&
        PARAM_PROP_MODIFIERS.has(prev.value) &&
        !PARAM_PROP_MODIFIERS.has(tok.value)
      ) {
        push(tok.start, tok.end)
      }
    }

    // Track pending declaration keywords before `{`.
    if (
      pendingDecl === 'type-literal' &&
      pendingParenDepth === 0 &&
      ((tok.kind === 'ident' && TYPE_DECL_STOP_KEYWORDS.has(tok.value)) ||
        (tok.newlineBefore &&
          !(
            prev?.kind === 'punct' &&
            (prev.value === '=' ||
              prev.value === '|' ||
              prev.value === '&' ||
              prev.value === ',' ||
              prev.value === '<')
          )))
    ) {
      pendingDecl = null
    }
    const afterDot = prev?.kind === 'punct' && prev.value === '.'
    if (pendingDecl === null && tok.kind === 'ident' && !afterDot) {
      if (tok.value === 'class' || tok.value === 'interface') {
        pendingDecl = tok.value
        pendingParenDepth = 0
      } else if (
        (tok.value === 'import' || tok.value === 'export') &&
        next &&
        (next.value === '{' ||
          (next.kind === 'ident' && next.value === 'type' && tokens[i + 2]?.value === '{') ||
          (tok.value === 'import' &&
            next.kind === 'ident' &&
            tokens[i + 2]?.value === ',' &&
            tokens[i + 3]?.value === '{'))
      ) {
        pendingDecl = 'import-export'
        pendingParenDepth = 0
      } else if (
        tok.value === 'type' &&
        next?.kind === 'ident' &&
        (!prev ||
          tok.newlineBefore ||
          (prev.kind === 'punct' &&
            (prev.value === ';' || prev.value === '{' || prev.value === '}')) ||
          (prev.kind === 'ident' && (prev.value === 'export' || prev.value === 'declare')))
      ) {
        pendingDecl = 'type-literal'
        pendingParenDepth = 0
      } else if (BLOCK_KEYWORDS.has(tok.value)) {
        pendingDecl = 'block'
        pendingParenDepth = 0
      }
    } else if (pendingDecl !== null && tok.kind === 'punct') {
      if (tok.value === '(' || tok.value === ')') {
        pendingParenDepth = Math.max(0, pendingParenDepth + (tok.value === '(' ? 1 : -1))
      } else if (tok.value === ';' && pendingParenDepth === 0) {
        pendingDecl = null
      }
    }

    if (tok.kind === 'punct' && tok.value === '{') {
      const kind = classifyBrace(tokens, i, stack, pendingParenDepth === 0 ? pendingDecl : null)
      if (pendingParenDepth === 0) {
        pendingDecl = null
      }
      stack.push({ kind, paren: 0, bracket: 0, expectingKey: isPropertyScope(kind) })
      continue
    }
    if (tok.kind === 'punct' && tok.value === '}') {
      stack.pop()
      const parent = stack.at(-1)
      if (
        parent &&
        (parent.kind === 'class' ||
          parent.kind === 'interface' ||
          parent.kind === 'type-literal') &&
        parent.paren === 0 &&
        parent.bracket === 0
      ) {
        parent.expectingKey = true
      }
      continue
    }
    if (!frame) {
      continue
    }

    if (tok.kind === 'punct' && tok.value === '(') {
      frame.paren++
      if (
        frame.kind === 'class' &&
        frame.paren === 1 &&
        prev?.kind === 'ident' &&
        prev.value === 'constructor'
      ) {
        inConstructorParams = true
        constructorParenDepth = 1
      }
      continue
    }
    if (tok.kind === 'punct' && tok.value === ')') {
      frame.paren = Math.max(0, frame.paren - 1)
      continue
    }

    // Computed string property key `[ 'key' ]` at member start.
    if (
      isPropertyScope(frame.kind) &&
      frame.paren === 0 &&
      frame.bracket === 0 &&
      frame.expectingKey &&
      tok.kind === 'punct' &&
      tok.value === '[' &&
      next?.kind === 'string' &&
      tokens[i + 2]?.kind === 'punct' &&
      tokens[i + 2].value === ']'
    ) {
      const after = tokens[i + 3]
      if (
        after?.kind === 'punct' &&
        ([':', '?:', '!:', '(', '?', '<'].includes(after.value) ||
          (frame.kind === 'class' && (after.value === '=' || after.value === ';')))
      ) {
        push(next.innerStart, next.innerEnd)
        frame.expectingKey = false
      }
    }

    if (tok.kind === 'punct' && tok.value === '[') {
      frame.bracket++
      continue
    }
    if (tok.kind === 'punct' && tok.value === ']') {
      frame.bracket = Math.max(0, frame.bracket - 1)
      continue
    }
    if (!isPropertyScope(frame.kind) || frame.paren > 0 || frame.bracket > 0) {
      continue
    }

    if (tok.kind === 'punct') {
      if (tok.value === ',' || tok.value === ';') {
        frame.expectingKey = true
      } else if ([':', '?:', '!:', '=', '...'].includes(tok.value)) {
        frame.expectingKey = false
      }
      continue
    }

    // Semicolons are optional between members on separate lines in class/interface/type-literal scopes.
    if (
      !frame.expectingKey &&
      tok.newlineBefore &&
      (frame.kind === 'class' || frame.kind === 'interface' || frame.kind === 'type-literal') &&
      !(prev?.kind === 'punct' && CONTINUATION_OPS.has(prev.value))
    ) {
      frame.expectingKey = true
    }
    if (!frame.expectingKey) {
      continue
    }

    // Member modifier before the actual property name (`readonly orcaY`, `get 'orcaY'()`).
    if (
      tok.kind === 'ident' &&
      MEMBER_MODIFIERS.has(tok.value) &&
      next &&
      (next.kind === 'ident' ||
        next.kind === 'string' ||
        (next.kind === 'punct' && (next.value === '[' || next.value === '*')))
    ) {
      continue
    }

    if (tok.kind === 'ident' || tok.kind === 'string') {
      const start = tok.kind === 'string' ? tok.innerStart : tok.start
      const end = tok.kind === 'string' ? tok.innerEnd : tok.end
      const nv = next?.kind === 'punct' ? next.value : null
      if (nv === ':' || nv === '?:' || nv === '!:') {
        push(start, end)
      } else if (
        nv === '(' ||
        nv === '<' ||
        (nv === '?' &&
          tokens[i + 2]?.kind === 'punct' &&
          (tokens[i + 2].value === '(' || tokens[i + 2].value === '<'))
      ) {
        if (!(tok.kind === 'ident' && tok.value === 'constructor')) {
          push(start, end)
        }
      } else if (
        frame.kind === 'class' &&
        (!next || nv === '=' || nv === ';' || nv === '}' || next.newlineBefore)
      ) {
        push(start, end)
      } else if (
        tok.kind === 'ident' &&
        (frame.kind === 'object' || frame.kind === 'destructuring') &&
        (nv === ',' || nv === '}' || nv === '=')
      ) {
        push(start, end, true)
      }
      frame.expectingKey = false
    }
  }

  return entries
}

/**
 * Returns `[start, end]` byte ranges (inner text for string literals) of every property-position
 * identifier or string literal in JS/TS or JSON source.
 */
export function findPropertyKeyRanges(text, isJson = false) {
  return findPropertyKeyEntries(text, isJson).map((e) => [e.start, e.end])
}

export {
  findCommentPropertyKeyRanges,
  findDocPropertyKeyRanges
} from './property-positions-text.mjs'
