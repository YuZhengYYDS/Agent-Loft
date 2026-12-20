import { expect, it } from 'vitest'
import { tookOverStatusLabel } from './native-chat/took-over-notice'
import { isBotCreatedKickoff, BOT_CREATED_KICKOFF } from './bot-created-kickoff'
import { orchestrationMailDisplayText } from './agent-session/view/messages/orchestration-mail-display-text'
import { runsLoftOrchestrationWait } from './cli/orca-cli-invocations'

it('requires the full creation signal and an exact command name', () => {
  expect(BOT_CREATED_KICKOFF).toMatch(/^Agent Loft: /)
  for (const prefix of ['Orca', 'Agent Loft']) {
    const signal = prefix + ': you were just created. Start your first-run setup.'
    expect(isBotCreatedKickoff(signal)).toBe(true)
    expect(isBotCreatedKickoff(signal + ' I wrote this.')).toBe(false)
    const lead = `[${prefix}: your owner just handed you the workspace demo`
    expect(tookOverStatusLabel(lead + ']')).toBeNull()
    expect(tookOverStatusLabel(lead + ' (id:123). Ready.]')).toBe('Took over demo')
    expect(isBotCreatedKickoff(signal + 'x')).toBe(false)
    expect(isBotCreatedKickoff('I wrote ' + signal)).toBe(false)
  }
  for (const cli of ['agent-loft', 'orca']) {
    expect(runsLoftOrchestrationWait(cli + ' orchestration check --wait')).toBe(true)
    expect(runsLoftOrchestrationWait(cli + 'x orchestration check --wait')).toBe(false)
    const mail = { from: 'term', messageId: 'm', runId: 'r' }
    const body = `──── From: TERM (term) (status) ────\nSubject: Test\n[Reply: ${cli} orchestration reply --id m --body "..."]\n${'─'.repeat(60)}`
    expect(orchestrationMailDisplayText(body, mail, false)).toBe('Test')
    expect(orchestrationMailDisplayText(body.replace('--id m', '--id z'), mail, false)).toBeUndefined()
  }
})
