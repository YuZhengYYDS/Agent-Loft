import { expect, it } from 'vitest'
import { DeepLinkState } from './deep-link-state'
import {
  encodePairingOffer,
  parsePairingCode,
  parsePairingCodeDetailed
} from '../../shared/remote-runtime/pairing/pairing'
import { parsePluginInstallLink } from '../../shared/plugins/catalog/plugin-install-link'
import { redactEphemeralVmRecipeDiagnosticText } from '../../shared/remote-runtime/ephemeral-vm-recipes/ephemeral-vm-recipe-diagnostic-redaction'

it.each(['orca', 'agent-loft'])(
  'routes only accepted %s links and serializes handoffs with the current scheme',
  (scheme) => {
    const state = new DeepLinkState()
    const token = 'x'.repeat(43)
    const routes = ['bot/b1?botItem=2', `bot/access-request?t=${token}`]
    expect(state.capture(routes.map((route) => `${scheme}://${route}`))).toBe(true)
    expect(state.drainArguments()).toEqual(routes.map((route) => `agent-loft://${route}`))
    for (const route of [
      'bot/b1?botItem=0',
      'bot/b1/other',
      'bot/b1?conversation=unknown:id',
      `github/link?t=${token}`,
      'github/link?t=short',
      'skills/share/abcdefghijklmnop',
      'bots/share/abcdefghijklmnop',
      'plugins/install?plugin=sample'
    ]) {
      expect(state.accepts(`${scheme}://${route}`)).toBe(false)
      expect(parsePluginInstallLink(`${scheme}://${route}`)).toBeNull()
    }
    expect(state.accepts(`x${scheme}://bot/b1`)).toBe(false)
  }
)
it.each(['orca', 'agent-loft'])(
  'reads nested %s pairing links, preserving route checks and redaction',
  (scheme) => {
    const offer = {
      v: 2,
      endpoint: 'ws://127.0.0.1:6768',
      deviceToken: 'fixture',
      publicKeyB64: Buffer.alloc(32, 7).toString('base64'),
      scope: 'runtime'
    } as const
    const url = encodePairingOffer(offer)
    expect(url.startsWith('agent-loft://pair?code=')).toBe(true)
    const link = url.replace('agent-loft:', `${scheme}:`)
    expect(parsePairingCode(link)).toEqual(offer)
    expect(parsePairingCodeDetailed(link)).toEqual({ ok: true, offer })
    expect(redactEphemeralVmRecipeDiagnosticText(link)).toBe('agent-loft://pair?code=[redacted]')
    for (const bad of [
      link.replace('pair?', 'pairing?'),
      link.replace('pair?', 'pair/path?'),
      `x${link}`
    ]) {
      expect(parsePairingCode(bad)).toBeNull()
    }
  }
)
