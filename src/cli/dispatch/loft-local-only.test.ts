import { expect, it } from 'vitest'
import { buildAgentFeatureSkillInstallCommand } from '../../shared/skills/installation/agent-feature-install-commands'
import {
  getReleaseRepoForChannel,
  getVersionChannel,
  normalizeTagToVersion
} from '../../shared/updater/release-channel'
import { COMMAND_SPECS } from '../specs'
import { dispatch, HANDLER_COMMAND_KEYS, type HandlerContext } from './dispatch'

it('omits old cloud CLI routes from discovery and dispatch', async () => {
  const names = new Set(COMMAND_SPECS.map((spec) => spec.path.join(' ')))
  for (const key of [
    'auth login',
    'auth logout',
    'skills share',
    'plugin catalog list',
    'plugin update',
    'bot connectors',
    'artifacts list',
    'slack list',
    'webhooks list'
  ]) {
    expect(names.has(key), key).toBe(false)
    expect(HANDLER_COMMAND_KEYS.has(key), key).toBe(false)
    await expect(dispatch(key.split(' '), {} as HandlerContext)).rejects.toThrow(/Unknown command/)
  }
  await expect(
    dispatch(['pair'], { flags: new Map([['relay', true]]) } as HandlerContext)
  ).rejects.toThrow(/relay is unavailable/)
  for (const key of ['skills install', 'account list', 'plugin install', 'pair']) {
    expect(names.has(key), key).toBe(true)
    expect(HANDLER_COMMAND_KEYS.has(key), key).toBe(true)
  }
})

it('uses bundled local skills and the Agent Loft version source', () => {
  expect(
    buildAgentFeatureSkillInstallCommand(['orchestration'], {
      sourceCommit: 'unused',
      global: false
    })
  ).toBe('agent-loft skills install --skill orchestration --local')
  expect(() =>
    buildAgentFeatureSkillInstallCommand(['bad command'], { sourceCommit: '' })
  ).toThrow()
  expect(getReleaseRepoForChannel('stable')).toBe('YuZhengYYDS/Agent-Loft')
  expect(getVersionChannel(normalizeTagToVersion('v1.6.0'))).toBe('stable')
})
