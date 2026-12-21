import { mkdtempSync, rmSync } from 'node:fs'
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
  rewriteLegacyCliCommands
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

describe('1.8.0/cli-command-names', () => {
  it('rewrites commands at command positions only', () => {
    expect(
      rewriteLegacyCliCommands(
        'Run `orca orchestration check` then orca status; the orca status badge stays'
      )
    ).toBe(
      'Run `agent-loft orchestration check` then agent-loft status; the orca status badge stays'
    )
  })

  it('rewrites automations and settings with valid hashes, once', () => {
    const { root, read } = seed({
      automations: [
        {
          id: 'a',
          prompt: 'orca orchestration check --wait',
          precheck: { command: 'orca status --json' }
        }
      ],
      settings: { agentCmdOverrides: { claude: 'orca claude-teams' }, note: 'orca of the sea' }
    })
    const run = () => CLI_COMMAND_NAMES_STEP.run({ root, log: () => {} })
    run()
    const once = read()
    expect(once).toEqual([
      [
        'automations',
        [
          {
            id: 'a',
            prompt: 'agent-loft orchestration check --wait',
            precheck: { command: 'agent-loft status --json' }
          }
        ]
      ],
      [
        'settings',
        { agentCmdOverrides: { claude: 'agent-loft claude-teams' }, note: 'orca of the sea' }
      ]
    ])
    run()
    expect(read()).toEqual(once)
  })
})
