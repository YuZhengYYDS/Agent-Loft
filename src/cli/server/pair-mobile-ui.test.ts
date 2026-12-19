import { expect, it, vi } from 'vitest'
import { PAIR_HANDLERS } from './pair'
import { parseArgs } from '../arguments/args'
import { COMMAND_SPECS } from '../specs'
import { HANDLER_COMMAND_KEYS } from '../dispatch/dispatch'
import type { RuntimeClient } from '../runtime/client'
import { getServeOptions } from '../../main/startup/serve-launch/serve-options'
import { normalizeServeModeArgv } from '../../main/startup/serve-launch/serve-mode-argv'
import {
  parseArgs as parseServer,
  ORCAD_USAGE
} from '../../main/orcad/serve-startup/orcad-command-arguments'

it('rejects retired routes at every entry before RPC, UI or server startup', async () => {
  const call = vi.fn()
  const client = { call } as unknown as RuntimeClient
  const specs = COMMAND_SPECS.filter((s) => ['pair', 'serve'].includes(s.path[0]))
  expect(JSON.stringify(specs) + ORCAD_USAGE).not.toMatch(/mobile|phone/i)
  expect(HANDLER_COMMAND_KEYS.has('pair mobile')).toBe(false)
  expect(PAIR_HANDLERS['pair mobile']).toBeUndefined()
  expect(() => parseArgs(['pair', 'mobile', 'target', '--help'])).toThrow()
  for (const name of ['mobile', 'mobile-pairing', 'serve-mobile-pairing', 'serve-mobile']) {
    for (const arg of ['--' + name, '--' + name + '=false']) {
      for (const cmd of ['pair', 'serve']) expect(() => parseArgs([cmd, arg])).toThrow()
      expect(() => getServeOptions(normalizeServeModeArgv(['app', 'serve', arg]))).toThrow()
      expect(() => getServeOptions(['app', '--serve', arg])).toThrow()
      expect(() => parseServer([arg])).toThrow()
    }
    await expect(
      PAIR_HANDLERS.pair({ client, flags: new Map([[name, true]]), cwd: '/tmp', json: true })
    ).rejects.toThrow()
  }
  expect(call).not.toHaveBeenCalled()
})

it('still creates runtime offers for computers', async () => {
  const call = vi.fn().mockResolvedValue({
    ok: true,
    result: { available: true, scope: 'runtime', pairingUrl: 'fixture' }
  })
  const log = vi.spyOn(console, 'log').mockImplementation(() => {})
  try {
    await PAIR_HANDLERS.pair({
      client: { call } as unknown as RuntimeClient,
      flags: new Map([['rotate', true]]),
      cwd: '/tmp',
      json: true
    })
    expect(call).toHaveBeenCalledWith(
      'pairing.createOffer',
      expect.objectContaining({ scope: 'runtime', rotate: true })
    )
    expect(parseServer(['--no-pairing']).noPairing).toBe(true)
  } finally {
    log.mockRestore()
  }
})
