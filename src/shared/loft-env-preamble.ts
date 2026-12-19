import { KEPT_ORCA_ENV } from './loft-env'

// Generated hook scripts still read the 1.7.0 ORCA_* names; 1.8.0 rewrites them and deletes this.
const MARKER = '# agent-loft: AGENT_LOFT_* fills the ORCA_* names below'
const JS_MARKER = '// agent-loft: AGENT_LOFT_* fills the ORCA_* names below'
const NAME = /(?<![A-Za-z0-9_])ORCA_([A-Z0-9_]*[A-Z0-9])/g

function legacyEnvSuffixes(content: string): string[] {
  const suffixes = new Set<string>()
  for (const match of content.matchAll(NAME)) {
    if (!KEPT_ORCA_ENV.has(match[0])) {
      suffixes.add(match[1])
    }
  }
  return [...suffixes].sort()
}

/** A new name with a value wins; otherwise a 1.7.0 terminal's ORCA_* stays. Nothing new is exported. */
export function withAgentLoftEnvPreamble(content: string): string {
  const newline = content.indexOf('\n')
  const shebang = newline === -1 ? content : content.slice(0, newline)
  if (!shebang.startsWith('#!') || content.includes(MARKER) || content.includes(JS_MARKER)) {
    return content
  }
  const suffixes = legacyEnvSuffixes(content)
  if (suffixes.length === 0) {
    return content
  }
  let lines: string[]
  if (/\bnode\b/.test(shebang)) {
    lines = [
      JS_MARKER,
      `for (const n of ${JSON.stringify(suffixes)}) { if (process.env['AGENT_LOFT_' + n]) process.env['ORCA_' + n] = process.env['AGENT_LOFT_' + n] }`
    ]
  } else if (/\b(?:sh|bash|zsh|dash)\b/.test(shebang)) {
    lines = [
      MARKER,
      ...suffixes.map(
        (n) => `if [ -n "\${AGENT_LOFT_${n}:-}" ]; then ORCA_${n}=$AGENT_LOFT_${n}; fi`
      )
    ]
  } else {
    return content
  }
  const eol = shebang.endsWith('\r') ? '\r\n' : '\n'
  const rest = newline === -1 ? '' : content.slice(newline + 1)
  return `${shebang}\n${lines.join(eol)}${eol}${rest}`
}

/** Inline commands in agent configs: the new name with a value, else the 1.7.0 one. */
export function posixLoftEnvValue(suffix: string): string {
  return `\${AGENT_LOFT_${suffix}:-\${ORCA_${suffix}-}}`
}

/** Nonempty when any of the names is set under either spelling. */
export function posixLoftEnvPresence(suffixes: readonly string[]): string {
  return [
    ...suffixes.map((s) => `\${AGENT_LOFT_${s}-}`),
    ...suffixes.map((s) => `\${ORCA_${s}-}`)
  ].join('')
}
