import { join } from 'node:path'
import { expect, it } from 'vitest'
import { publishedEnvName, singleNames, withAgentLoftEnv } from './loft-env'
import { REVIEWED } from './loft-env-read-review.test-harness'
import { scanLoftEnvReadSites, scanSources } from './loft-env-read-sites.test-harness'

const repoRoot = join(__dirname, '../..')

// Terminals, agents and tools get AGENT_LOFT_* on macOS and Linux. A generated script, plugin or
// config that reads only ORCA_X silently loses the value there (setup→agent sequencing, OpenCode's
// startup prompt, the relay MCP token and Codex's inline images all broke this way).
it('every read of an ORCA_ name that withAgentLoftEnv renames can see the new name, or is reviewed', () => {
  const sites = scanLoftEnvReadSites(repoRoot)
  const missing = sites
    .filter((site) => site.status === 'missing')
    .map((site) => `${site.file}:${site.line} ${site.form} ${site.name}`)
  expect(missing).toEqual([])
  const used = new Set(
    sites.flatMap((site) => [site.file, `${site.file}#${site.name.slice(2, -1)}`])
  )
  expect(Object.keys(REVIEWED).filter((key) => !used.has(key))).toEqual([])
})

it('the scan sees names written through constants, helpers and third-party configs', () => {
  const sites = scanSources([
    ['src/x/names.ts', "export const IMAGE_ENV = 'ORCA_IMAGE_PROTOCOL'"],
    [
      'src/x/reads.ts',
      [
        "import { IMAGE_ENV } from './names'",
        "import { jsEnvRead, posixEnvRead } from '../loft-env'",
        'export const sh = `if [ "$${IMAGE_ENV}" = 1 ]; then :; fi`',
        'export const setup = `bash -c \'eval "\\${${IMAGE_ENV}:?missing}"\'`',
        'export const js = `const v = process.env.${IMAGE_ENV}`',
        'export const ps = `$v = $env:${IMAGE_ENV}`',
        "export const codex = `bearer_token_env_var='${IMAGE_ENV}'`",
        'export const opencode = `{env:${IMAGE_ENV}}`',
        'export const named = (name: string) => `process.env.${name}`',
        'export const ok1 = `[ "${posixEnvRead(IMAGE_ENV)}" ]`',
        'export const ok2 = `const v = ${jsEnvRead(IMAGE_ENV)}`',
        'export const ok3 = `"\\${AGENT_LOFT_PANE_KEY:-\\${ORCA_PANE_KEY:-}}"`',
        'export const inProcess = process.env.ORCA_PANE_KEY'
      ].join('\n')
    ],
    ['src/x/probe.py', 'pane = os.environ.get("ORCA_PANE_KEY")'],
    ['src/x/launcher', 'profile=${ORCA_USER_DATA_PATH:-}'],
    ['src/x/kept.sh', 'echo "$ORCA_PROVIDER_TREE"']
  ])
  expect(sites.map((site) => [site.line, site.form, site.status])).toEqual([
    [3, 'shell', 'missing'],
    [4, 'shell', 'missing'],
    [5, 'js', 'missing'],
    [6, 'powershell', 'missing'],
    [7, 'config-ref', 'missing'],
    [8, 'config-ref', 'missing'],
    [9, 'dynamic', 'missing'],
    [10, 'shell', 'fallback'],
    [11, 'js', 'fallback'],
    [12, 'shell', 'fallback'],
    [13, 'process.env', 'adopted'],
    [1, 'python', 'missing'],
    [1, 'shell', 'missing']
  ])
})

// A config that names a variable (Codex bearer_token_env_var, OpenCode {env:X}, a Claude header)
// must name the one the published env carries: renamed on macOS and Linux, kept on Windows.
it.each(['darwin', 'linux', 'win32'] as const)(
  'publishedEnvName matches the %s env',
  (platform) => {
    for (const name of ['ORCA_PANE_KEY', ...singleNames.map((suffix) => `ORCA_${suffix}`)]) {
      expect(withAgentLoftEnv({ [name]: 'v' }, platform)[publishedEnvName(name, platform)]).toBe(
        'v'
      )
    }
  }
)
