import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { COMMAND_SPECS } from '../../cli/specs'

// macOS ships only `agent-loft`; a command built as `orca <subcommand>` cannot be run there.
const ROOT = path.resolve(__dirname, '../..')
const SCANNED = ['main', 'shared', 'preload', 'renderer/src', 'cli']
// Help specs are rewritten to the invoked name when printed.
const SKIPPED = /\.test\.|__tests__|fixture|\/evals?\/|-eval\/|^cli\/(specs|discovery)\//

const KEPT: Record<string, string> = {
  'shared/agent-launch/catalog/tui-agent-config.ts|orca claude-teams':
    'Linux SSH/headless launch; macOS uses launchCmdByPlatform.darwin',
  'shared/remote-runtime/orcad-lifecycle/orcad-stale-lock-reclaim.ts|orca serve':
    'names the server process on SSH hosts',
  'main/orcad/serve-startup/orcad-local-serve-selection.ts|orca serve': 'log prefix',
  'main/mcp-servers/mcp-server-set-key-secret.ts|orca mcp': 'HKDF info string; must not change',
  'main/bots/bot-look-around-policy.ts|orca bot': 'matches parsed command names'
}

function sourceFiles(): string[] {
  return SCANNED.flatMap((dir) =>
    readdirSync(path.join(ROOT, dir), { recursive: true, encoding: 'utf8' })
      .map((file) => path.posix.join(dir, file.split(path.sep).join('/')))
      .filter((file) => /\.tsx?$/.test(file) && !SKIPPED.test(file))
  )
}

function bareOrcaCommands(): Map<string, string[]> {
  const commands = [...new Set(COMMAND_SPECS.map((spec) => spec.path[0]))].join('|')
  // A quote opening a string or argv entry right after code punctuation, not inline prose.
  const opener = String.raw`(?:^\s*|(?:[=(:,\[?{]|\breturn|=>|\?\?|\|\|)\s*)`
  const literal = new RegExp(`${opener}['"\`](orca (?:${commands}))\\b`)
  const argv = new RegExp(`['"]orca['"],\\s*['"](${commands})['"]`)
  const found = new Map<string, string[]>()
  for (const file of sourceFiles()) {
    const lines = readFileSync(path.join(ROOT, file), 'utf8').split('\n')
    lines.forEach((line, index) => {
      if (/^\s*(\/\/|\*|\/\*)/.test(line)) {
        return
      }
      const match = literal.exec(line) ?? argv.exec(line)
      if (match) {
        const command = match[1].startsWith('orca ') ? match[1] : `orca ${match[1]}`
        const key = `${file}|${command}`
        found.set(key, [...(found.get(key) ?? []), `${file}:${index + 1}: ${line.trim()}`])
      }
    })
  }
  return found
}

describe('bare orca command literals', () => {
  it('builds commands with the platform CLI name instead of bare orca', () => {
    const found = bareOrcaCommands()
    // Each kept use is allowed once, so a new one in the same file still fails.
    const unexpected = [...found].flatMap(([key, where]) => (key in KEPT ? where.slice(1) : where))
    expect(unexpected).toEqual([])
    expect(Object.keys(KEPT).filter((key) => !found.has(key))).toEqual([])
  })
})
