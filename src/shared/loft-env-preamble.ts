import { LEGACY_PANE_ENV_NAMES } from './legacy/orca-persisted-names'

// Remove in 1.9.0: generated scripts read the 1.8.0 names, which a pane started by 1.7.0 lacks.
const MARKER = '# agent-loft: env names of panes started by 1.7.x'
const JS_MARKER = '// agent-loft: env names of panes started by 1.7.x'
const NAME = /(?<![A-Za-z0-9_])AGENT_LOFT_[A-Z0-9_]*[A-Z0-9]/g

/** [new, old] pairs for the pane names the script reads. */
function preamblePairs(content: string): [string, string][] {
  const pairs = new Map<string, string>()
  for (const match of content.matchAll(NAME)) {
    const legacy = LEGACY_PANE_ENV_NAMES[match[0]]
    if (legacy) {
      pairs.set(match[0], legacy)
    }
  }
  return [...pairs].sort(([a], [b]) => a.localeCompare(b))
}

/** Exported, so helpers the script starts (node cores, curl) see it too. */
export function withAgentLoftEnvPreamble(content: string): string {
  const newline = content.indexOf('\n')
  const shebang = newline === -1 ? content : content.slice(0, newline)
  if (!shebang.startsWith('#!') || content.includes(MARKER) || content.includes(JS_MARKER)) {
    return content
  }
  const pairs = preamblePairs(content)
  if (pairs.length === 0) {
    return content
  }
  let lines: string[]
  if (/\bnode\b/.test(shebang)) {
    lines = [
      JS_MARKER,
      `for (const [n, o] of ${JSON.stringify(pairs)}) { if (!process.env[n] && process.env[o]) process.env[n] = process.env[o] }`
    ]
  } else if (/\b(?:sh|bash|zsh|dash)\b/.test(shebang)) {
    lines = [
      MARKER,
      ...pairs.map(
        ([n, o]) => `if [ -z "\${${n}:-}" ] && [ -n "\${${o}:-}" ]; then export ${n}="$${o}"; fi`
      )
    ]
  } else {
    return content
  }
  const eol = shebang.endsWith('\r') ? '\r\n' : '\n'
  const rest = newline === -1 ? '' : content.slice(newline + 1)
  return `${shebang}\n${lines.join(eol)}${eol}${rest}`
}

/** Inline commands in agent configs: the 1.8.0 name with a value, else a 1.7.x pane's. */
export function posixLoftEnvValue(name: string): string {
  const legacy = LEGACY_PANE_ENV_NAMES[name]
  return legacy ? `\${${name}:-\${${legacy}-}}` : `\${${name}-}`
}

/** Nonempty when any of the names is set, under a 1.7.x pane's spelling too. */
export function posixLoftEnvPresence(names: readonly string[]): string {
  return [
    ...names.map((n) => `\${${n}-}`),
    ...names.flatMap((n) => (LEGACY_PANE_ENV_NAMES[n] ? [`\${${LEGACY_PANE_ENV_NAMES[n]}-}`] : []))
  ].join('')
}
