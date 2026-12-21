import { describe, expect, it } from 'vitest'
import {
  readCodexSharedSqliteHome,
  stripCodexSharedSqliteHome
} from './toml/config-toml-shared-sqlite-home'
import {
  isOnlyCodexDaemonOverride,
  stripCodexDaemonOverride
} from './shared-server/codex-daemon-socket-path-guard'

describe('Codex config marker comments written by 1.7.x', () => {
  it('still reads and strips the shared sqlite_home line', () => {
    const config =
      'sqlite_home = "/store" # orca: Codex history shared across accounts\nmodel = "x"\n'
    expect(readCodexSharedSqliteHome(config)).toBe('/store')
    expect(stripCodexSharedSqliteHome(config)).toBe('model = "x"\n')
    const current = config.replace('# orca:', '# agent-loft:')
    expect(readCodexSharedSqliteHome(current)).toBe('/store')
    expect(stripCodexSharedSqliteHome(current)).toBe('model = "x"\n')
  })

  it('still strips the daemon auto-start override and recognizes a config that only holds it', () => {
    const old =
      '[features]\ndaemon_auto_start = false # orca: CODEX_HOME too long for the daemon socket\n'
    expect(isOnlyCodexDaemonOverride(old)).toBe(true)
    expect(stripCodexDaemonOverride(old).trim()).toBe('')
    const current = old.replace('# orca:', '# agent-loft:')
    expect(isOnlyCodexDaemonOverride(current)).toBe(true)
    expect(stripCodexDaemonOverride(current).trim()).toBe('')
  })
})
