import { spawnSync } from 'node:child_process'
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import { buildAgentDraftLaunchPlan } from '../../../shared/agent-launch/startup/tui-agent-startup'
import { withAgentLoftEnv } from '../../../shared/loft-env'
import { LEGACY_ENV_PREFIX } from '../../../shared/legacy/orca-persisted-names'
import { getPiPrefillExtensionSource } from './prefill-extension-source'

const DRAFT = 'secret draft text'
const dirs: string[] = []
afterEach(() => {
  for (const dir of dirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true })
  }
})

it.each([
  ['pi', 'PI_PREFILL'],
  ['omp', 'OMP_PREFILL']
] as const)(
  '%s draft survives the darwin env rename and leaves no copy behind',
  async (agent, suffix) => {
    const plan = buildAgentDraftLaunchPlan({
      agent,
      draft: DRAFT,
      cmdOverrides: {},
      platform: 'darwin'
    })
    const env = withAgentLoftEnv({ ...plan!.env, AGENT_LOFT_PANE_KEY: 'pane' }, 'darwin')
    expect(env[`AGENT_LOFT_${suffix}`]).toBe(DRAFT)
    expect(env).not.toHaveProperty(`${LEGACY_ENV_PREFIX}${suffix}`)

    const saved = { ...process.env }
    Object.assign(process.env, env)
    try {
      let handler: ((event: unknown, ctx: unknown) => Promise<void>) | undefined
      const source = getPiPrefillExtensionSource(agent).replace('export default ', 'return ')
      // eslint-disable-next-line @typescript-eslint/no-implied-eval
      new Function(source)()({ on: (_event: string, fn: typeof handler) => (handler = fn) })
      const setEditorText = vi.fn()
      await handler!({ reason: 'startup' }, { hasUI: true, ui: { setEditorText } })
      expect(setEditorText).toHaveBeenCalledWith(DRAFT)
      expect(process.env).not.toHaveProperty(`AGENT_LOFT_${suffix}`)
      expect(process.env).not.toHaveProperty(`${LEGACY_ENV_PREFIX}${suffix}`)
    } finally {
      for (const key of Object.keys(process.env)) {
        if (!(key in saved)) {
          delete process.env[key]
        }
      }
      Object.assign(process.env, saved)
    }

    const bin = mkdtempSync(join(tmpdir(), 'loft-prefill-'))
    dirs.push(bin)
    writeFileSync(join(bin, agent), '#!/bin/sh\nexit 0\n')
    chmodSync(join(bin, agent), 0o755)
    const run = spawnSync('/bin/bash', ['-c', `${plan!.launchCommand}\nenv`], {
      env: { ...env, PATH: `${bin}:/usr/bin:/bin`, HOME: bin },
      encoding: 'utf8',
      timeout: 20_000
    })
    expect(run.status).toBe(0)
    expect(run.stdout).toContain('AGENT_LOFT_PANE_KEY=pane')
    expect(run.stdout).not.toContain(DRAFT)
  }
)
