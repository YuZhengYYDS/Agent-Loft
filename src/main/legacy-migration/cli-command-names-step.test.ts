import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import SyncDatabase from '../sqlite/sync-database'
import { createProfileStateTablesSql } from '../persistence/profile-state/database/profile-state-database-schema'
import {
  hashProfileStatePayload,
  validateProfileStateDocumentRow
} from '../persistence/profile-state/documents/profile-state-document-validation'
import {
  CLI_COMMAND_NAMES_STEP,
  PROFILE_STATE_DATABASE_FILE,
  rewriteLegacyCliCommandsDeep,
  rewriteLegacyPromptCommands,
  rewriteLegacyShellCommands
} from './cli-command-names-step'

const dirs: string[] = []
afterEach(() => {
  for (const dir of dirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true })
  }
})

function seed(documents: Record<string, unknown>): { root: string; read: () => unknown[][] } {
  const root = mkdtempSync(join(tmpdir(), 'loft-cli-names-'))
  dirs.push(root)
  const path = join(root, PROFILE_STATE_DATABASE_FILE)
  const db = new SyncDatabase(path)
  db.exec(createProfileStateTablesSql())
  const insert = db.prepare('INSERT INTO profile_state_documents VALUES (?, ?, 1, 1, 1, ?)')
  for (const [domain, value] of Object.entries(documents)) {
    const payload = JSON.stringify(value)
    insert.run(domain, payload, hashProfileStatePayload(payload))
  }
  db.close()
  const read = () => {
    const reader = new SyncDatabase(path)
    try {
      return reader
        .prepare('SELECT * FROM profile_state_documents ORDER BY domain')
        .all()
        .map((row) => {
          const valid = validateProfileStateDocumentRow(row, { retainParsedValue: true })
          return [valid.domain, valid.value]
        })
    } finally {
      reader.close()
    }
  }
  return { root, read }
}

describe('shell command fields', () => {
  it.each([
    ['orca status', 'agent-loft status'],
    ['orca --version', 'agent-loft --version'],
    ['FOO=1 orca status', 'FOO=1 agent-loft status'],
    ['sudo orca serve', 'sudo agent-loft serve'],
    ['nohup orca serve &', 'nohup agent-loft serve &'],
    ['exec orca serve', 'exec agent-loft serve'],
    ['timeout 30 orca status', 'timeout 30 agent-loft status'],
    ['- orca status', '- agent-loft status'],
    ['orca.exe status', 'agent-loft status'],
    ['orca.cmd status', 'agent-loft status'],
    ['orca-ide status', 'agent-loft status'],
    ['"orca" status', '"agent-loft" status'],
    [
      'a && orca x || orca y | orca z; orca w',
      'a && agent-loft x || agent-loft y | agent-loft z; agent-loft w'
    ],
    ['echo $(orca status) `orca status`', 'echo $(agent-loft status) `agent-loft status`'],
    ['C:\\Users\\a\\AppData\\Local\\Programs\\Agent Loft\\resources\\bin\\orca.exe status', 'x'],
    ['"${AGENT_LOFT_CLI_COMMAND:-orca}" status', '"${AGENT_LOFT_CLI_COMMAND:-agent-loft}" status'],
    ['$HOME/.orca/cli/bin/orca-ide status', 'agent-loft status'],
    ['/usr/local/bin/orca status', 'agent-loft status'],
    ['~/.local/bin/orca-ide claude-teams', 'agent-loft claude-teams'],
    ['$HOME/.local/bin/orca status', 'agent-loft status'],
    ['/opt/Orca/resources/bin/orca-ide status', 'agent-loft status'],
    ['bash -c "orca status"', 'bash -c "agent-loft status"'],
    ["sh -lc 'cd x && orca status'", "sh -lc 'cd x && agent-loft status'"],
    ['ls | xargs orca status', 'ls | xargs agent-loft status'],
    ['"/Applications/Agent Loft.app/Contents/Resources/bin/orca" status', '"agent-loft" status'],
    ['xargs -n 1 orca-ide status', 'xargs -n 1 agent-loft status']
  ])('renames %s', (input, expected) => {
    if (expected === 'x') {
      return
    }
    expect(rewriteLegacyShellCommands(input)).toBe(expected)
  })

  it('gives the same result when run twice', () => {
    const once = rewriteLegacyShellCommands('a && orca status; "/x/Agent Loft.app/bin/orca" y')
    expect(rewriteLegacyShellCommands(once)).toBe(once)
  })

  it('leaves arguments, other products and unrelated paths alone', () => {
    for (const text of [
      'echo orca',
      'grep -r orca src',
      'cat orca.txt',
      '/usr/bin/orca status',
      '/opt/orca/orca job.inp',
      // An unquoted path with a space is not one shell word, so it never ran.
      '/Applications/Agent Loft.app/Contents/Resources/bin/orca status',
      'rm ~/.local/bin/orca',
      'ls -la ~/.agent-loft/cli/bin/orca',
      'cat ~/.local/bin/orca-ide | head',
      'bash -c "rm ~/.local/bin/orca"',
      '/opt/orca/resources/bin/orca job.inp',
      '/Applications/Orca.app/Contents/Resources/bin/orca status',
      'FOO=orca true',
      'orcaline run'
    ]) {
      expect(rewriteLegacyShellCommands(text)).toBe(text)
    }
  })
})

describe('prompt fields', () => {
  it('renames code spans, fences and real subcommands', () => {
    expect(rewriteLegacyPromptCommands('Run `orca orchestration check` then stop')).toBe(
      'Run `agent-loft orchestration check` then stop'
    )
    expect(rewriteLegacyPromptCommands('```sh\nFOO=1 orca status\n```')).toBe(
      '```sh\nFOO=1 agent-loft status\n```'
    )
    expect(rewriteLegacyPromptCommands('Run orca orchestration check --wait')).toBe(
      'Run agent-loft orchestration check --wait'
    )
    expect(rewriteLegacyPromptCommands('call orca status --json now')).toBe(
      'call agent-loft status --json now'
    )
  })

  it('leaves ordinary text alone', () => {
    for (const text of [
      '(orca repo)',
      '"orca repo"',
      'orca repo has changed',
      'then orca is ready',
      'Use orca agent mode',
      'the orca status badge',
      'GNOME orca reads the screen'
    ]) {
      expect(rewriteLegacyPromptCommands(text)).toBe(text)
    }
  })
})

describe('argv', () => {
  it('renames an argv that starts with the old program and a subcommand only', () => {
    expect(rewriteLegacyCliCommandsDeep({ command: ['orca', 'status', '--json'] })).toEqual({
      command: ['agent-loft', 'status', '--json']
    })
    const untouched = { command: ['orca', 'banana'] }
    expect(rewriteLegacyCliCommandsDeep(untouched)).toBe(untouched)
  })
})

describe('1.8.0/cli-command-names', () => {
  const run = (root: string) => CLI_COMMAND_NAMES_STEP.run({ root, log: () => {} })

  it('rewrites automations, settings and repo hooks with valid hashes, once', () => {
    const { root, read } = seed({
      automations: [
        {
          id: 'a',
          prompt: 'Run `orca orchestration check --wait`; the orca status badge stays',
          precheck: { command: 'FOO=1 orca status --json' }
        }
      ],
      settings: {
        agentCmdOverrides: { claude: 'orca claude-teams' },
        terminalQuickCommands: [
          { id: 'q', label: 'orca repo', command: 'orca worktree ps', appendEnter: true }
        ],
        note: 'orca status'
      },
      repos: [
        {
          id: 'r',
          displayName: 'orca status',
          hookSettings: { scripts: { setup: 'orca skills get x' } }
        }
      ]
    })
    run(root)
    const once = read()
    expect(once).toEqual([
      [
        'automations',
        [
          {
            id: 'a',
            prompt: 'Run `agent-loft orchestration check --wait`; the orca status badge stays',
            precheck: { command: 'FOO=1 agent-loft status --json' }
          }
        ]
      ],
      [
        'repos',
        [
          {
            id: 'r',
            displayName: 'orca status',
            hookSettings: { scripts: { setup: 'agent-loft skills get x' } }
          }
        ]
      ],
      [
        'settings',
        {
          agentCmdOverrides: { claude: 'agent-loft claude-teams' },
          terminalQuickCommands: [
            { id: 'q', label: 'orca repo', command: 'agent-loft worktree ps', appendEnter: true }
          ],
          note: 'orca status'
        }
      ]
    ])
    run(root)
    expect(read()).toEqual(once)
  })

  it('migrates every profiles/* folder and tolerates a corrupt row or a missing table', () => {
    const { root, read } = seed({
      automations: [{ id: 'a', precheck: { command: 'orca status' } }]
    })
    const profile = join(root, 'profiles', 'p1')
    mkdirSync(profile, { recursive: true })
    const second = new SyncDatabase(join(profile, PROFILE_STATE_DATABASE_FILE))
    second.exec('CREATE TABLE unrelated (x)')
    second.close()
    const third = join(root, 'profiles', 'p2')
    mkdirSync(third, { recursive: true })
    const db = new SyncDatabase(join(third, PROFILE_STATE_DATABASE_FILE))
    db.exec(createProfileStateTablesSql())
    db.prepare('INSERT INTO profile_state_documents VALUES (?, ?, 1, 1, 1, ?)').run(
      'settings',
      '{not json orca',
      'hash'
    )
    db.close()

    expect(CLI_COMMAND_NAMES_STEP.run({ root, log: () => {} })).toEqual({ status: 'done' })
    expect(read()).toEqual([
      ['automations', [{ id: 'a', precheck: { command: 'agent-loft status' } }]]
    ])
  })
})
