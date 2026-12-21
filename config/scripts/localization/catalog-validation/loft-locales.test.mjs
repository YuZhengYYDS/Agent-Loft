import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { SUPPORTED_UI_LOCALES } from '../../../../src/shared/i18n/ui-locale'
import { createLoftI18n } from '../../../../src/shared/i18n/loft-i18n-instance'
import { repairTranslatedValue } from '../../locale-catalog/locale-translation-policy.mjs'
import { collectGlossaryViolations } from './locale-glossary-checks.mjs'

function catalog(name) {
  return JSON.parse(readFileSync(`src/renderer/src/i18n/${name}.json`, 'utf8'))
}

const english = catalog('locales/en')
const keys = [
  'loft.google.personalAppDomain',
  'loft.mobile.sidebar',
  'loft.mobile.sidebarDescription',
  'loft.pairing.directRoute',
  'skills.localEmpty'
]

it.each(SUPPORTED_UI_LOCALES)('renders local setup and pairing copy in %s', async (locale) => {
  const { i18n, translate } = createLoftI18n({
    englishResources: catalog('en-runtime-required'),
    loadCatalog: async (language) => catalog(`locales/${language}`)
  })
  await i18n.changeLanguage(locale)
  for (const key of keys) {
    const fallback = key.split('.').reduce((node, part) => node[part], english)
    expect(fallback).toBeTruthy()
    const text = translate(key, fallback)
    expect(text.trim()).not.toBe('')
    expect(text).not.toMatch(/{{|https?:|Agent Loft|Relay/i)
    if (locale !== 'en') {
      expect(text).not.toEqual(fallback)
    }
  }
  const hint = translate(
    'components.settings.mobile.remote.localDescription',
    english.components.settings.mobile.remote.localDescription,
    { host: 'dev-box' }
  )
  expect(hint).toContain('dev-box')
  expect(hint).toContain('Tailscale')
})

it('keeps product names while checking generic agent terminology in Korean', () => {
  const samples = new Map([
    ['brand', 'Agent Loft를 엽니다.'],
    ['keyword', 'agent loft'],
    ['label', 'Agent Loft Agent'],
    ['generic', 'agent']
  ])
  expect(collectGlossaryViolations(samples, 'ko').map(({ key }) => key)).toEqual([
    'label',
    'generic'
  ])
})

it('distinguishes network proxies from agents in branded Chinese copy', () => {
  const repair = (enValue, localeValue) =>
    repairTranslatedValue({ key: 'sample', enValue, localeValue, locale: 'zh' })
  expect(repair('Proxy URL for Agent Loft', 'Agent Loft 的代理 URL')).toBe('Agent Loft 的代理 URL')
  expect(repair('Agent Loft user-agent', 'Agent Loft 用户代理')).toBe('Agent Loft 用户代理')
  expect(repair('Agent Loft agents', 'Agent Loft 代理')).toBe('Agent Loft 智能体')
})
