import { spawnSync } from 'node:child_process'
import { agentLoftEnvName } from './loft-env'
import {
  pathStatus,
  REVIEWED,
  type ReadSite,
  type ReadStatus
} from './loft-env-read-review.test-harness'

export const NAME = 'ORCA_[A-Z0-9_]*[A-Z0-9]'
export const NAME_ONLY = new RegExp(`^${NAME}$`)
export const UNKNOWN = '\u2063'

// Ways generated text (shell, fish, PowerShell, cmd, JS, Python, Rust, Swift, C) or a third-party
// config (Codex bearer_token_env_var, OpenCode {env:X}) reads or names a variable.
const TEXT_READS: [string, RegExp][] = [
  ['shell', new RegExp(`\\$\\{?[#+!]?(${NAME})(?![A-Z0-9_])`, 'g')],
  ['fish', new RegExp(`\\bset -q (${NAME})\\b`, 'g')],
  ['powershell', new RegExp(`\\$env:(${NAME})\\b(?!\\s*=[^=])`, 'gi')],
  ['powershell', new RegExp(`GetEnvironmentVariable\\(\\s*['"](${NAME})['"]`, 'g')],
  ['cmd', new RegExp(`[%!](${NAME})[%!:]`, 'g')],
  [
    'js',
    new RegExp(
      `(?<!delete\\s)\\benv(?:\\?\\.|\\.|\\[\\s*['"\`])(${NAME})\\b['"\`]?\\]?(?!\\s*=[^=])`,
      'g'
    )
  ],
  [
    'python',
    new RegExp(`(?:getenv|environ\\.get|\\.get|environ\\[)\\(?\\s*['"](${NAME})['"]`, 'g')
  ],
  ['rust', new RegExp(`env::var(?:_os)?\\(\\s*"(${NAME})"`, 'g')],
  ['swift', new RegExp(`environment\\[\\s*"(${NAME})"\\s*\\]`, 'g')],
  ['config-ref', new RegExp(`\\{env:(${NAME})\\}`, 'g')],
  ['config-ref', new RegExp(`env_var\\w*\\s*[=:]\\s*['"]?(${NAME})`, 'g')]
]

export function trackedFiles(root: string): string[] {
  const out = spawnSync('git', ['ls-files', '-z'], { cwd: root, maxBuffer: 1 << 28 })
  return out.stdout.toString('utf8').split('\0').filter(Boolean)
}

export function isRenamed(name: string): boolean {
  return agentLoftEnvName(name) !== name
}

type Text = { text: string; line: number }

// Names the text sets for itself (`ORCA_X=…`, `set -gx ORCA_X`, `process.env.ORCA_X = …`).
function selfSet(text: string, name: string): boolean {
  return new RegExp(
    `(?:^|[\\s;(])(?:export\\s+|set\\s+-g?x?\\s+)?${name}=|set -gx ${name}\\b|env\\.${name}\\s*=[^=]|env\\[['"]${name}['"]\\]\\s*=[^=]`,
    'm'
  ).test(text)
}

export function textReads(file: string, chunk: Text, context: string, out: ReadSite[]): void {
  const fixed = pathStatus(file)
  for (const [form, pattern] of TEXT_READS) {
    for (const match of chunk.text.matchAll(pattern)) {
      const name = match[1]
      if (!isRenamed(name)) {
        continue
      }
      const line = chunk.line + chunk.text.slice(0, match.index).split('\n').length - 1
      const review = REVIEWED[file]
      let status: ReadStatus
      let why: string | undefined
      if (context.includes(agentLoftEnvName(name))) {
        status = 'fallback'
      } else if (fixed || form === 'cmd') {
        status = fixed ?? 'windows'
      } else if (
        review &&
        (!review.names || review.names.includes(name)) &&
        (!review.forms || review.forms.includes(form))
      ) {
        status = review.status
        why = review.why
      } else if (selfSet(context, name)) {
        status = 'self'
      } else {
        status = 'missing'
      }
      out.push({ file, line, name, form, status, ...(why ? { why } : {}) })
    }
  }
}

export function scanText(file: string, text: string, out: ReadSite[]): void {
  const lines = text.split('\n')
  if (lines.some((line) => line.length > 2000)) {
    return
  }
  lines.forEach((line, index) => {
    const window = lines.slice(Math.max(0, index - 4), index + 5).join('\n')
    textReads(file, { text: line, line: index + 1 }, `${window}\n${remapped(text)}`, out)
  })
}

// A launcher that copies AGENT_LOFT_<suffix> into ORCA_<suffix> in a `for suffix in …` loop.
function remapped(text: string): string {
  const out: string[] = []
  for (const loop of text.matchAll(/for suffix in ([^;]+);\s*do\s+primary=AGENT_LOFT_\$suffix/g)) {
    out.push(
      ...loop[1]
        .split(/[\s\\]+/)
        .filter(Boolean)
        .map((suffix) => `AGENT_LOFT_${suffix}`)
    )
  }
  return out.join('\n')
}
