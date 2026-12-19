import { describe, expect, it } from 'vitest'

import { findCommandSpec, isCommandGroup } from '../arguments/args'
import { COMMAND_SPECS } from '../specs'
import { buildAgentContext } from './agent-context'
import { ROOT_HELP_TEXT_PRIMARY } from './root-help-text-primary'
import { formatCommandHelp, formatGroupHelp } from './help'

describe('formatGroupHelp', () => {
  it('reaches every command, hidden ones included, from its group typed by name', () => {
    for (const spec of COMMAND_SPECS) {
      for (let depth = 1; depth < spec.path.length; depth++) {
        const group = spec.path.slice(0, depth)
        if (findCommandSpec(COMMAND_SPECS, group)) {
          continue
        }
        expect(isCommandGroup(COMMAND_SPECS, group), group.join(' ')).toBe(true)
      }
    }
    expect(formatGroupHelp(COMMAND_SPECS, ['bot', 'look-around'])).toContain('  set ')
    expect(formatGroupHelp(COMMAND_SPECS, ['bot'])).not.toContain('  look-around set ')
  })
})

describe('formatCommandHelp', () => {
  it("shows terminal wait's --for conditions on terminal wait only", () => {
    const withConditions = COMMAND_SPECS.filter((spec) =>
      formatCommandHelp(spec).includes('exit|tui-idle')
    ).map((spec) => spec.path.join(' '))
    expect(withConditions).toEqual(['terminal wait'])
  })

  it("shows worktree rm's --force removal text on worktree rm only", () => {
    const withRemovalText = COMMAND_SPECS.filter((spec) =>
      formatCommandHelp(spec).includes('does not force branch deletion')
    ).map((spec) => spec.path.join(' '))
    expect(withRemovalText).toEqual(['worktree rm'])
  })

  it.each([
    ['orchestration', 'send'],
    ['worktree', 'create'],
    ['worktree', 'rm'],
    ['agent', 'launch']
  ])('documents every %s %s option', (...path) => {
    const spec = findCommandSpec(COMMAND_SPECS, path)
    expect(spec).toBeDefined()
    const optionsBlock =
      formatCommandHelp(spec!).split('\n\nNotes:')[0]?.split('\nOptions:\n')[1] ?? ''
    const bareFlags = optionsBlock
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => /^--[a-z0-9-]+$/.test(line))
    expect(bareFlags).toEqual([])
  })

  it('describes --force on every command that accepts it', () => {
    const bareForce = COMMAND_SPECS.filter((spec) => spec.allowedFlags.includes('force'))
      .filter((spec) =>
        formatCommandHelp(spec)
          .split('\n')
          .some((line) => line.trim() === '--force')
      )
      .map((spec) => spec.path.join(' '))
    expect(bareForce).toEqual([])
  })
})

it('describes available Agent Loft commands consistently in root help and agent context', () => {
  const { commands } = buildAgentContext(COMMAND_SPECS)
  const names = commands.map((spec) => spec.command)
  for (const key of [
    'bot reply',
    'automations trigger-options',
    'plugin install',
    'skills install'
  ]) {
    expect(ROOT_HELP_TEXT_PRIMARY).toContain(key)
    expect(names).toContain(key)
  }
  expect(names).toContain('bot composio setup')
  expect(names).not.toContain('bot composio events')
  expect(names).not.toContain('automations watch-pr')
  const reply = commands.find((spec) => spec.command === 'bot reply')
  expect(reply?.flags).toEqual(expect.arrayContaining(['text', 'text-file']))
  expect(reply?.flags).not.toContain('card-file')
  for (const text of [ROOT_HELP_TEXT_PRIMARY, JSON.stringify(commands)]) {
    expect(text).not.toMatch(
      /skills share|artifacts share|plugin (catalog|update)|bot connectors|slack (post|find)|webhooks list|(?:agent-loft|orca) auth login/
    )
  }
})
