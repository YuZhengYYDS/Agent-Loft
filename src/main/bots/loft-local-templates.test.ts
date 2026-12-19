import { expect, it } from 'vitest'
import { BOT_TEMPLATES, BOT_TEMPLATE_CATALOG, botTemplate } from '../../shared/bots/bot-templates'
import {
  botTemplateCreation,
  templatePackage,
  type BotTemplateCreateParams
} from './bot-template-create'

it('rejects all eight disabled IDs even through the unknown-template seed fallback', () => {
  const blocked = [
    'incident-notes',
    'oncall-handoff',
    'followup',
    'spec-drafts',
    'deploy-watch',
    'support',
    'feedback',
    'bug-intake'
  ]
  expect(BOT_TEMPLATE_CATALOG).toHaveLength(24)
  expect(BOT_TEMPLATES).toHaveLength(16)
  for (const id of blocked) {
    expect(botTemplate(id)).toBeNull()
    expect(() =>
      botTemplateCreation({} as Parameters<typeof botTemplateCreation>[0], {
        name: 'Fixture',
        fromTemplate: { id, skills: [] }
      } satisfies BotTemplateCreateParams)
    ).toThrow(/unavailable cloud service/)
  }
  for (const template of BOT_TEMPLATES) {
    const original = BOT_TEMPLATE_CATALOG.find((t) => t.id === template.id)!
    expect(template.events).toEqual([])
    expect(template.connectors).not.toContain('slack')
    expect(template.schedules).toEqual(original.schedules)
    expect(templatePackage(template, []).setup.eventsSuggested).toEqual([])
    if (original.events.length)
      expect(template.reports).toBe(
        template.schedules.length ? 'Here, Mondays at 9 AM' : 'Here, when you ask'
      )
  }
})
