import { createHash } from 'node:crypto'
import { readFileSync, realpathSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { LOFTD_SERVER_ENTRY_FILENAME } from '../../shared/remote-runtime/loftd-distribution/loftd-artifacts'
import {
  assertLoftdServerRuntime,
  handoffToBundledLoftd
} from './runtime-launch/loftd-bundled-runtime'
import { ORCAD_EXIT_CONFIGURATION } from './serve-startup/loftd-configuration-exit'
import { enableManagedLoftdCompileCache } from './runtime-launch/loftd-compile-cache'

declare const LOFTD_SERVER_SHA256: string

let loadServer: (() => void) | undefined

try {
  if (!handoffToBundledLoftd()) {
    assertLoftdServerRuntime()
    const entry = realpathSync(process.argv[1] ?? __filename)
    const server = join(dirname(entry), LOFTD_SERVER_ENTRY_FILENAME)
    if (createHash('sha256').update(readFileSync(server)).digest('hex') !== LOFTD_SERVER_SHA256) {
      throw new Error('The Agent Loft server does not match its launcher')
    }
    loadServer = () => {
      enableManagedLoftdCompileCache(dirname(entry))
      createRequire(entry)(server)
    }
  }
} catch (error) {
  console.error('orcad: failed to launch:', error)
  process.exit(ORCAD_EXIT_CONFIGURATION)
}

loadServer?.()
