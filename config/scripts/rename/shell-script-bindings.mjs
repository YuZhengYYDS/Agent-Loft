// Static binding checkers for generated POSIX, Fish, and Windows .cmd shell scripts.
// Verifies variable reads (including `${var:-default}`), shell function definitions vs calls,
// nested single-quoted `sh -c` / `bash -c` scripts, and batch labels/variables.

const SHELL_BUILTINS = new Set([
  'status',
  'pipestatus',
  'precmd_functions',
  'preexec_functions',
  'chpwd_functions',
  'zsh_eval_context',
  'fpath',
  'path',
  'cdpath',
  'manpath',
  'mailpath',
  'signals',
  'reply',
  'match',
  'mbegin',
  'mend',
  'widgets',
  'functions',
  'aliases',
  'jobstates',
  'funcstack'
])

const BRAND_SHELL_IDENT_RE = /^_*((?:orca|loft)d?)_([a-z][a-z0-9_]*)$/

export function oppositeBrandTwin(name) {
  const m = BRAND_SHELL_IDENT_RE.exec(name)
  if (!m) {
    return null
  }
  const lead = name.slice(0, name.indexOf(m[1]))
  const stem = m[1]
  const rest = m[2]
  const flipped =
    stem === 'orca' ? 'loft' : stem === 'loft' ? 'orca' : stem === 'orcad' ? 'loftd' : 'orcad'
  return `${lead}${flipped}_${rest}`
}

/** Strips single-quoted spans and `#` comments while preserving line structure. */
function stripSingleQuotesAndComments(script) {
  let out = ''
  let i = 0
  const n = script.length
  let inDouble = false
  let inSingle = false
  while (i < n) {
    const c = script[i]
    if (inSingle) {
      if (c === "'") {
        inSingle = false
        out += "'"
      } else {
        out += c === '\n' ? '\n' : ' '
      }
      i++
      continue
    }
    if (inDouble) {
      if (c === '\\' && i + 1 < n) {
        out += '  '
        i += 2
        continue
      }
      if (c === '"') {
        inDouble = false
      }
      out += c
      i++
      continue
    }
    if (c === '\\' && i + 1 < n) {
      out += '  '
      i += 2
      continue
    }
    if (c === "'") {
      inSingle = true
      out += "'"
      i++
      continue
    }
    if (c === '"') {
      inDouble = true
      out += '"'
      i++
      continue
    }
    if (c === '#' && (i === 0 || /[\s;|&({]/.test(script[i - 1]))) {
      while (i < n && script[i] !== '\n') {
        i++
      }
      continue
    }
    out += c
    i++
  }
  return out
}

/** Extracts single-quoted `sh -c '...'` / `bash -c '...'` payloads (unescaping `'\''`). */
export function extractNestedPosixScripts(script) {
  const nested = []
  const re = /\b(?:sh|bash)[ \t]+-(?:[a-zA-Z]*c)[ \t]+'/g
  for (const m of script.matchAll(re)) {
    let i = m.index + m[0].length
    let body = ''
    while (i < script.length) {
      if (script[i] === "'") {
        if (script.startsWith("'\\''", i)) {
          body += "'"
          i += 4
          continue
        }
        if (script.startsWith(`'"'"'`, i)) {
          body += "'"
          i += 5
          continue
        }
        break
      }
      body += script[i]
      i++
    }
    if (body.length > 0) {
      nested.push(body)
    }
  }
  return nested
}

/** Collects every variable assigned or bound in a POSIX/bash/zsh script. */
function collectAssignedVars(code, rawScript) {
  const assigned = new Set()
  for (const m of code.matchAll(
    /(?<![A-Za-z0-9_])([A-Za-z_][A-Za-z0-9_]*)(?:\[[^\]]*\])?\+?=(?!=)/g
  )) {
    assigned.add(m[1])
  }
  for (const m of rawScript.matchAll(
    /(?:PROMPT_COMMAND|prompt_command|trap)[^\n]*'[^'\n]*(?<![A-Za-z0-9_])([A-Za-z_][A-Za-z0-9_]*)\+?=(?!=)/g
  )) {
    assigned.add(m[1])
  }
  for (const m of code.matchAll(
    /\b(?:for|select)[ \t]+([A-Za-z_][A-Za-z0-9_]*)(?=[ \t]*(?:\bin\b|[;\n]))/g
  )) {
    assigned.add(m[1])
  }
  // `read [-flags] var1 var2 ...` (-a/-ra binds an array variable; -d/-n/-N/-p/-t/-u/-i take a non-var arg).
  for (const m of code.matchAll(
    /\bread(?:[ \t]+(?:-[dNnptui][ \t]+[^ \t;|&)\n]+|-[a-zA-Z]+))*[ \t]+([A-Za-z_][A-Za-z0-9_]*(?:[ \t]+[A-Za-z_][A-Za-z0-9_]*)*)/g
  )) {
    for (const tok of m[1].split(/[ \t]+/)) {
      if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(tok)) {
        assigned.add(tok)
      }
    }
  }
  for (const m of code.matchAll(
    /\b(?:local|typeset|declare|readonly|export)(?:[ \t]+-[a-zA-Z]+)*[ \t]+([^\n;|&)]+)/g
  )) {
    for (const tok of m[1].split(/[ \t]+/)) {
      const name = tok.replace(/\+?=.*$/, '')
      if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) {
        assigned.add(name)
      }
    }
  }
  for (const m of code.matchAll(/\bprintf[ \t]+-v[ \t]+([A-Za-z_][A-Za-z0-9_]*)/g)) {
    assigned.add(m[1])
  }
  for (const m of code.matchAll(/\beval[ \t]+["']?([A-Za-z_][A-Za-z0-9_]*)=/g)) {
    assigned.add(m[1])
  }
  for (const m of code.matchAll(
    /\(\([^)]*\b([A-Za-z_][A-Za-z0-9_]*)[ \t]*(?:\+\+|--|[+\-*/%]?=(?!=))/g
  )) {
    assigned.add(m[1])
  }
  for (const m of code.matchAll(
    /\bunset[ \t]+(?!-f\b)([A-Za-z_][A-Za-z0-9_]*(?:[ \t]+[A-Za-z_][A-Za-z0-9_]*)*)/g
  )) {
    for (const tok of m[1].split(/[ \t]+/)) {
      if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(tok)) {
        assigned.add(tok)
      }
    }
  }
  return assigned
}

function collectUnguardedReadVars(code) {
  const presenceGuarded = new Set()
  for (const m of code.matchAll(/\[\[?[ \t]+-n[ \t]+"?\$\{([A-Za-z_][A-Za-z0-9_]*):?-[^}]*\}"?/g)) {
    presenceGuarded.add(m[1])
  }
  const reads = new Set()
  for (const m of code.matchAll(
    /\$(?:(\{)([#!]?)([A-Za-z_][A-Za-z0-9_]*)([^}]*)\}|([A-Za-z_][A-Za-z0-9_]*))/g
  )) {
    if (m[1]) {
      const prefixOp = m[2]
      const name = m[3]
      const rest = m[4]
      if (!prefixOp && /^:?-/.test(rest)) {
        continue
      }
      if (!presenceGuarded.has(name)) {
        reads.add(name)
      }
    } else if (!presenceGuarded.has(m[5])) {
      reads.add(m[5])
    }
  }
  return reads
}

function collectAllReadVars(code) {
  const reads = new Set()
  for (const m of code.matchAll(
    /\$(?:(\{)([#!+]?)([A-Za-z_][A-Za-z0-9_]*)[^}]*\}|([A-Za-z_][A-Za-z0-9_]*))/g
  )) {
    const name = m[1] ? m[3] : m[4]
    if (name) {
      reads.add(name)
    }
  }
  return reads
}

function collectDefinedShellFunctions(code) {
  const defined = new Set()
  for (const m of code.matchAll(/(?<![A-Za-z0-9_])([A-Za-z_][A-Za-z0-9_]*)[ \t]*\(\s*\)/g)) {
    defined.add(m[1])
  }
  for (const m of code.matchAll(/\bfunction[ \t]+([A-Za-z_][A-Za-z0-9_]*)(?![A-Za-z0-9_])/g)) {
    defined.add(m[1])
  }
  return defined
}

/** Verifies every lowercase `_*orca_*`/`_*loft_*` shell function call/hook is defined in the script. */
export function findUnboundShellFunctions(script) {
  const code = stripSingleQuotesAndComments(script)
  const defined = collectDefinedShellFunctions(code)
  const assigned = collectAssignedVars(code, script)
  const unbound = new Set()
  const checkCall = (name) => {
    if (BRAND_SHELL_IDENT_RE.test(name) && !defined.has(name) && !assigned.has(name)) {
      unbound.add(name)
    }
  }

  const cmdRe =
    /(?:^|[\n;|&({]|\$\(|\b(?:if|elif|then|else|do)\b|!)[ \t]*(_*(?:orca|loft)d?_[a-z][a-z0-9_]*)(?=[ \t]|$|[\n;|&)}])/g
  for (const m of code.matchAll(cmdRe)) {
    const tail = code.slice(m.index + m[0].length, m.index + m[0].length + 4)
    if (!/^\s*\(\s*\)/.test(tail) && !/^\+?=(?!=)/.test(tail)) {
      checkCall(m[1])
    }
  }
  for (const m of code.matchAll(
    /\b(?:unset[ \t]+-f|unfunction)[ \t]+([A-Za-z_][A-Za-z0-9_]*(?:[ \t]+[A-Za-z_][A-Za-z0-9_]*)*)/g
  )) {
    for (const tok of m[1].split(/[ \t]+/)) {
      checkCall(tok)
    }
  }
  for (const m of script.matchAll(
    /\btrap[ \t]+['"]?(_*(?:orca|loft)d?_[a-z][a-z0-9_]*)['"]?[ \t]/g
  )) {
    checkCall(m[1])
  }
  for (const m of code.matchAll(
    /\bzle[ \t]+-N[ \t]+[^ \t\n]+[ \t]+(_*(?:orca|loft)d?_[a-z][a-z0-9_]*)/g
  )) {
    checkCall(m[1])
  }
  for (const fn of defined) {
    const twin = oppositeBrandTwin(fn)
    if (twin && new RegExp(`(?<![A-Za-z0-9_])${twin}(?![A-Za-z0-9_])`).test(script)) {
      unbound.add(`${twin} (opposite-brand twin of defined function ${fn})`)
    }
  }
  return [...unbound].sort()
}

/** Verifies ALL lowercase `_*orca_*`/`_*loft_*` reads (including `${var:-default}`) are bound and unsplit. */
export function findBrandVarBindingErrors(script, allowedOptional = new Set()) {
  const code = stripSingleQuotesAndComments(script)
  const assigned = collectAssignedVars(code, script)
  const errors = []
  for (const name of collectAllReadVars(code)) {
    if (!BRAND_SHELL_IDENT_RE.test(name)) {
      continue
    }
    const twin = oppositeBrandTwin(name)
    if (twin && assigned.has(twin) && !assigned.has(name)) {
      errors.push(`${name} (split-brand read; script assigns ${twin})`)
    } else if (!assigned.has(name) && !allowedOptional.has(name)) {
      errors.push(`${name} (unbound defaulted/guarded brand read)`)
    }
  }
  return errors.sort()
}

export function findUnboundShellReads(script) {
  const code = stripSingleQuotesAndComments(script)
  const assigned = collectAssignedVars(code, script)
  const unbound = []
  for (const name of collectUnguardedReadVars(code)) {
    if (assigned.has(name) || SHELL_BUILTINS.has(name) || /^[A-Z][A-Z0-9_]*$/.test(name)) {
      continue
    }
    unbound.push(name)
  }
  return unbound.sort()
}

/** Runs variable, `${var:-default}`, and function invariants recursively across nested `sh -c` scripts. */
export function auditPosixScript(script, allowedOptional = new Set()) {
  const errors = []
  const visit = (body, label) => {
    const unboundVars = findUnboundShellReads(body)
    if (unboundVars.length > 0) {
      errors.push(`${label}unbound reads [${unboundVars.join(', ')}]`)
    }
    const brandErrs = findBrandVarBindingErrors(body, allowedOptional)
    if (brandErrs.length > 0) {
      errors.push(`${label}brand var errors [${brandErrs.join(', ')}]`)
    }
    const unboundFns = findUnboundShellFunctions(body)
    if (unboundFns.length > 0) {
      errors.push(`${label}unbound functions [${unboundFns.join(', ')}]`)
    }
    for (const [idx, sub] of extractNestedPosixScripts(body).entries()) {
      visit(sub, `${label}nested[${idx}]: `)
    }
  }
  visit(script, '')
  return errors
}

/** Validates Fish shell scripts: every lowercase `_*orca_*`/`_*loft_*` `$var` read and function call is bound. */
export function auditFishScript(script) {
  const assigned = new Set()
  const definedFns = new Set()
  const errors = []
  for (const m of script.matchAll(
    /\bset(?:[ \t]+-[a-zA-Z]+)*[ \t]+([A-Za-z_][A-Za-z0-9_]*)(?![A-Za-z0-9_])/g
  )) {
    assigned.add(m[1])
  }
  for (const m of script.matchAll(/\bfor[ \t]+([A-Za-z_][A-Za-z0-9_]*)[ \t]+in\b/g)) {
    assigned.add(m[1])
  }
  for (const m of script.matchAll(/\bfunction[ \t]+([A-Za-z_][A-Za-z0-9_]*)(?![A-Za-z0-9_])/g)) {
    definedFns.add(m[1])
  }
  for (const m of script.matchAll(/\$(_*(?:orca|loft)d?_[a-z][a-z0-9_]*)(?![A-Za-z0-9_])/g)) {
    if (!assigned.has(m[1])) {
      errors.push(`unbound fish var $${m[1]}`)
    }
  }
  for (const m of script.matchAll(
    /(?:^|[\n;(]|\bfunctions[ \t]+-e)[ \t]*(_*(?:orca|loft)d?_[a-z][a-z0-9_]*)(?=[ \t]|$|[\n;)])/g
  )) {
    if (!definedFns.has(m[1]) && !assigned.has(m[1])) {
      errors.push(`unbound fish function ${m[1]}`)
    }
  }
  return [...new Set(errors)].sort()
}

/** Validates Windows `.cmd` scripts: every `:label` jump and lowercase `_*orca_*`/`_*loft_*` var read is bound. */
export function auditWindowsCmdScript(script) {
  const labels = new Set()
  const assigned = new Set()
  const errors = []
  for (const rawLine of script.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (/^rem\b/i.test(line) || line.startsWith('::')) {
      continue
    }
    const labelMatch = /^:([A-Za-z_][A-Za-z0-9_]*)$/.exec(line)
    if (labelMatch) {
      labels.add(labelMatch[1].toLowerCase())
      continue
    }
    for (const m of line.matchAll(/\bset(?:\s+\/[a-zA-Z]+)*\s+"?([A-Za-z_][A-Za-z0-9_]*)=/gi)) {
      assigned.add(m[1].toLowerCase())
    }
  }
  for (const rawLine of script.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (/^rem\b/i.test(line) || line.startsWith('::')) {
      continue
    }
    for (const m of line.matchAll(/\b(?:goto|call)\s+:([A-Za-z_][A-Za-z0-9_]*)/gi)) {
      if (!labels.has(m[1].toLowerCase())) {
        errors.push(`unbound cmd label :${m[1]}`)
      }
    }
    for (const m of line.matchAll(
      /(?:%|!)([a-z_]*(?:orca|loft)d?_[a-z][a-z0-9_]*)(?::[^%!]+)?(?:%|!)|\bdefined\s+([a-z_]*(?:orca|loft)d?_[a-z][a-z0-9_]*)\b/g
    )) {
      const name = m[1] || m[2]
      if (!assigned.has(name.toLowerCase())) {
        errors.push(`unbound cmd var ${name}`)
      }
    }
  }
  return [...new Set(errors)].sort()
}
