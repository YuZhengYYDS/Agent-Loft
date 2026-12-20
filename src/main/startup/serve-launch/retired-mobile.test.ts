import { expect, it } from 'vitest'
import { getServeOptions } from './serve-options'
import { normalizeServeModeArgv } from './serve-mode-argv'
import {
  parseArgs as parseServer,
  ORCAD_USAGE
} from '../../loftd/serve-startup/loftd-command-arguments'

it('rejects retired mobile options before server startup', () => {
  expect(parseServer(['--no-pairing']).noPairing).toBe(true)
  expect(ORCAD_USAGE).not.toMatch(/mobile|phone/i)
  for (const name of ['mobile', 'mobile-pairing', 'serve-mobile-pairing', 'serve-mobile']) {
    for (const arg of ['--' + name, '--' + name + '=false']) {
      expect(() => getServeOptions(normalizeServeModeArgv(['app', 'serve', arg]))).toThrow()
      expect(() => getServeOptions(['app', '--serve', arg])).toThrow()
      expect(() => parseServer([arg])).toThrow()
    }
  }
})
