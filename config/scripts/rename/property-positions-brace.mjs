// Brace classification helpers for property-positions.mjs.

const wordSet = (s) => new Set(s.split(' '))
const BLOCK_KEYWORDS = wordSet(
  'if else for while do try catch finally switch function namespace module'
)
const OBJECT_BEFORE_PUNCT = wordSet('= ( [ , ? && || ?? & | !')
const OBJECT_BEFORE_KEYWORDS = wordSet(
  'return yield await throw default export typeof void const let var in of'
)
const JSX_BEFORE_LT_KEYWORDS = wordSet(
  'return yield await throw case default export else do typeof void new in of'
)
const TYPE_DECL_STOP_KEYWORDS = wordSet(
  'const let var function class interface export import return if for while switch try do throw'
)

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

function isTypeAnnotationColon(tokens, i, parent) {
  if (parent?.kind === 'interface' || parent?.kind === 'type-literal') {
    return true
  }
  if (parent && parent.kind !== 'block' && parent.kind !== 'class') {
    return false
  }
  // Walk back to reject ternary `cond ? a : { ... }` where a standalone `?` precedes `:` at depth 0.
  let paren = 0
  let bracket = 0
  let brace = 0
  for (let k = i - 2; k >= 0 && k >= i - 64; k--) {
    const t = tokens[k]
    if (t.kind !== 'punct') {
      continue
    }
    const v = t.value
    if (v === ')') {
      paren++
    } else if (v === '(') {
      if (paren === 0) {
        return true
      }
      paren--
    } else if (v === ']') {
      bracket++
    } else if (v === '[') {
      if (bracket === 0) {
        return false
      }
      bracket--
    } else if (v === '}') {
      brace++
    } else if (v === '{') {
      if (brace === 0) {
        return true
      }
      brace--
    } else if (paren === 0 && bracket === 0 && brace === 0) {
      if (v === '?') {
        return false
      }
      if (v === ';') {
        return true
      }
    }
  }
  return true
}

export function classifyBrace(tokens, i, stack, pendingDecl) {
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
    if (prev.value === 'as' || prev.value === 'satisfies') {
      return 'type-literal'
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
    if (prev.value === ':' || prev.value === '?:') {
      if (prev.value === ':' && isSwitchCaseColon(tokens, i, parent)) {
        return 'block'
      }
      return isTypeAnnotationColon(tokens, i, parent) ? 'type-literal' : 'object'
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
