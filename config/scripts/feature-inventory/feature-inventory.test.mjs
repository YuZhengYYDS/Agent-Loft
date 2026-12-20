// Feature parity guard for the Orca → Agent Loft rename: no user-reachable feature may disappear.
//
// The inventory (settings keys and defaults, settings UI, IPC channels, RPC methods, CLI commands and
// flags, automation triggers, shared enums, bundled skills, agent CLIs, env names, start-up calls,
// URLs, modules) is compared with feature-inventory.baseline.json after collapsing orca/Orca/ORCA_,
// orcad and agent-loft/AGENT_LOFT_ spellings, so renaming an item keeps it.
//
// When a removal is intended (a feature is retired on purpose):
//   node config/scripts/feature-inventory/feature-inventory.mjs update-baseline
// then commit the baseline and list the removed lines in the PR body with the reason.
// Additions never fail; refresh the baseline in the same way so later removals of them are caught.
import { describe, expect, it } from 'vitest'
import { checkAgainstBaseline, diffInventories, normalizeName } from './feature-inventory.mjs'

describe('feature inventory', () => {
  it('still has every feature in the baseline', () => {
    const { failures } = checkAgainstBaseline()
    expect(failures).toEqual([])
  }, 60_000)

  it('treats renamed items as kept and dropped ones as removed', () => {
    expect(normalizeName('ORCA_PANE_KEY')).toBe(normalizeName('AGENT_LOFT_PANE_KEY'))
    expect(normalizeName('orcad.lock')).toBe(normalizeName('agent-loft-daemon.lock'))
    expect(normalizeName('orca automations list')).toBe(
      normalizeName('agent-loft automations list')
    )
    const report = diffInventories(
      { 'cli.commands': ['orca skills update', 'orca slack post'] },
      { 'cli.commands': ['agent-loft skills update'] }
    )
    expect(report['cli.commands'].removed).toEqual(['loft slack post'])
  })
})
