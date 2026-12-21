// C5 preservation invariants: test fixtures/goldens, license notices, generated skill references,
// upstream stablyai/orca-* links, and frozen/excluded paths must not be mutated by C5.
import { describe, expect, it } from 'vitest'
import { analyzeFile, applyMatches } from './rename-match.mjs'
import { FROZEN_FILE } from './rename-rules.mjs'
import { treeContext } from './orca-to-loft.mjs'

describe('C5 preservation rules', () => {
  it('excludes test goldens/fixtures, license notices, and generated skill references from C5', () => {
    const cases = [
      [
        'src/renderer/src/components/sidebar/__goldens__/sidebar-list/case.txt',
        'ITEM owning=project:p-orca\n'
      ],
      ['src/main/runtime/__fixtures__/codex-turn.txt', 'Orca terminal capture\n'],
      ['resources/licenses/ripgrep/RUST-CRATE-NOTICES.txt', 'Orca ships ripgrep.\n'],
      [
        'src/cli/skills/guides/agent-loft-plugin-authoring/references/host-api.md',
        '- `--orca-background`: App canvas\n'
      ]
    ]
    const ctx = treeContext(
      [...cases.map(([f]) => f), FROZEN_FILE],
      new Map([...cases, [FROZEN_FILE, '']])
    )
    for (const [file, text] of cases) {
      const matches = analyzeFile(file, text, { ...ctx, fileWords: new Set() })
      expect(matches.filter((m) => m.stage === 'c5')).toEqual([])
      expect(applyMatches(text, matches, 'c5')).toBe(text)
    }
  })

  it('keeps upstream stablyai/orca-* URLs and frozen/excluded paths intact while renaming prose', () => {
    const docFile = 'docs/sample.md'
    const docText = [
      'Orca prose renames.',
      'Upstream [stablyai/orca-plugins](https://github.com/stablyai/orca-plugins) stays.',
      'Frozen src/shared/legacy/orca-persisted-names.ts and config/nsis/orca-process-check.nsh stay.',
      'Run tsx --conditions=orca-source.'
    ].join('\n')
    const ctx = treeContext(
      [docFile, FROZEN_FILE],
      new Map([
        [docFile, docText],
        [FROZEN_FILE, '']
      ])
    )
    const matches = analyzeFile(docFile, docText, { ...ctx, fileWords: new Set() })
    expect(applyMatches(docText, matches, 'c5')).toBe(
      [
        'Agent Loft prose renames.',
        'Upstream [stablyai/orca-plugins](https://github.com/stablyai/orca-plugins) stays.',
        'Frozen src/shared/legacy/orca-persisted-names.ts and config/nsis/orca-process-check.nsh stay.',
        'Run tsx --conditions=orca-source.'
      ].join('\n')
    )
  })
})
