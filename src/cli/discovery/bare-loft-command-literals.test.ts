import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { COMMAND_SPECS } from '../../cli/specs'

// macOS ships only `agent-loft`; a command built as `orca <subcommand>` cannot be run there.
const ROOT = path.resolve(__dirname, '../..')
const SCANNED = ['main', 'shared', 'preload', 'renderer/src', 'cli']
// Help specs are rewritten to the invoked name when printed.
const SKIPPED = /\.test\.|__tests__|fixture|\/evals?\/|-eval\/|^cli\/(specs|discovery)\//

/** File → [uses, why]. Uses must match exactly, so a new one in a listed file still fails. */
const KEPT: Record<string, [number, string]> = {
  'shared/remote-runtime/loftd-lifecycle/loftd-stale-lock-reclaim.ts': [
    1,
    'names the server process on SSH hosts'
  ],
  'main/loftd/serve-startup/loftd-local-serve-selection.ts': [1, 'log prefix'],
  'main/loftd/instance-lock/loftd-lock-clone-machine.ts': [1, 'SSH servers run `orca serve`'],
  'main/managed-server/lifecycle/loftd-managed-runtime-context.ts': [1, 'WSL hosts (Windows only)'],
  'shared/legacy/orca-persisted-names.ts': [1, 'frozen HKDF info string; must not change'],
  'main/bots/bot-look-around-policy.ts': [1, 'matches parsed command names']
}

function sourceFiles(): string[] {
  return SCANNED.flatMap((dir) =>
    readdirSync(path.join(ROOT, dir), { recursive: true, encoding: 'utf8' })
      .map((file) => path.posix.join(dir, file.split(path.sep).join('/')))
      .filter((file) => /\.tsx?$/.test(file) && !SKIPPED.test(file))
  )
}

function bareLoftPatterns(): RegExp[] {
  const commands = [...new Set(COMMAND_SPECS.map((spec) => spec.path[0]))].join('|')
  // A quote opening a string right after code punctuation, e.g. launchCmd: 'orca claude-teams'.
  const opener = String.raw`(?:^\s*|(?:[=(:,\[?{]|\breturn|=>|\?\?|\|\|)\s*)`
  return [
    new RegExp(`${opener}['"\`](?=orca (?:${commands})\\b)`, 'g'),
    // Inline code in prose: "Run `orca plugin logs`".
    new RegExp(`\`(?=orca (?:${commands})\\b)`, 'g'),
    // argv arrays: ['orca', 'orchestration', ...].
    new RegExp(`['"](?=orca['"],\\s*['"](?:${commands})['"])`, 'g'),
    // Process launches: spawn('orca', [...]).
    /\b(?:spawn|spawnSync|execFile|execFileSync|execa|fork)\(\s*['"`](?=orca(?:-dev|-ide)?['"`])/g
  ]
}

/** File → the lines that start a command with bare orca, one entry per use. */
function bareLoftUses(): Map<string, string[]> {
  const patterns = bareLoftPatterns()
  const found = new Map<string, string[]>()
  for (const file of sourceFiles()) {
    const lines = readFileSync(path.join(ROOT, file), 'utf8').split('\n')
    lines.forEach((line, index) => {
      if (/^\s*(\/\/|\*|\/\*)/.test(line)) {
        return
      }
      // Patterns overlap on a template literal that starts with a command; count each position once.
      const starts = new Set(
        patterns.flatMap((pattern) =>
          [...line.matchAll(pattern)].map((match) => match.index + match[0].length)
        )
      )
      for (let use = 0; use < starts.size; use++) {
        found.set(file, [...(found.get(file) ?? []), `${file}:${index + 1}: ${line.trim()}`])
      }
    })
  }
  return found
}

describe('bare orca command literals', () => {
  it('builds commands with the platform CLI name instead of bare orca', () => {
    const found = bareLoftUses()
    const unexpected = [...found].flatMap(([file, uses]) => uses.slice(KEPT[file]?.[0] ?? 0))
    expect(unexpected).toEqual([])
    const stale = Object.entries(KEPT)
      .filter(([file, [uses]]) => (found.get(file)?.length ?? 0) !== uses)
      .map(([file]) => `${file}: ${found.get(file)?.length ?? 0} uses`)
    expect(stale).toEqual([])
  }, 60_000)
})
