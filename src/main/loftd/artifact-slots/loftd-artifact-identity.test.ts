import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { listLoftdArtifactFilenames, readLoftdArtifactIdentity } from './loftd-artifact-identity'
import { loftdStandaloneArtifactFilenames } from '../../../shared/remote-runtime/loftd-distribution/loftd-standalone-artifacts'
import { computeLoftdFullVersion } from '../../../../config/scripts/loftd-distribution/server-bundle/loftd-artifact-version.mjs'

const dirs: string[] = []

afterEach(() => {
  for (const dir of dirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true })
  }
})

function seedStandaloneSlot(target: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'orcad-standalone-identity-'))
  dirs.push(dir)
  for (const filename of loftdStandaloneArtifactFilenames(target, null)) {
    const filePath = join(dir, filename)
    mkdirSync(dirname(filePath), { recursive: true })
    writeFileSync(filePath, filename === '.server-target' ? `${target}\n` : `content:${filename}\n`)
  }
  return dir
}

describe('standalone orcad artifact identity without mobile-web/manifest.json', () => {
  it('enumerates CLI, workers, native helpers, and assets when mobile-web manifest is absent', async () => {
    const dir = seedStandaloneSlot('linux-x64-glibc')
    const filenames = await listLoftdArtifactFilenames(dir)

    expect(filenames).toContain('orcad')
    expect(filenames).toContain('out/cli/index.js')
    expect(filenames).toContain('out/package.json')
    expect(filenames).toContain('daemon-entry.js')
    expect(filenames).toContain('session-scanner-service-entry.js')
    expect(filenames).toContain('bin/orca-terminal-host')
    expect(filenames).toContain('bin/orca-sidecar')
    expect(filenames).toContain('bin/journal-file-lock')
    expect(filenames).toContain('bin/orca-provider-exec')
    expect(filenames).toContain('ripgrep/linux-x64/rg')
    expect(filenames).not.toContain('out/mobile-web/manifest.json')
  })

  it('includes Windows addons and ConPTY files when mobile-web manifest is absent', async () => {
    const dir = seedStandaloneSlot('win32-x64')
    const filenames = await listLoftdArtifactFilenames(dir)

    expect(filenames).toContain('orcad.exe')
    expect(filenames).toContain('windows-process-tree.node')
    expect(filenames).toContain('windows-security.node')
    expect(filenames).toContain('windows-registry.node')
    expect(filenames).toContain('bin/orca.exe')
    expect(filenames).toContain('bin/conpty/conpty.dll')
    expect(filenames).toContain('bin/conpty/OpenConsole.exe')
  })

  it('matches computeOrcadFullVersion and changes when a worker or CLI file changes', async () => {
    const dir = seedStandaloneSlot('darwin-arm64')
    const builtVersion = computeLoftdFullVersion(dir, {
      target: 'darwin-arm64',
      agentBrowserFilename: null,
      standalone: true
    })
    const readVersion = await readLoftdArtifactIdentity(dir)
    expect(readVersion).toBe(builtVersion)

    writeFileSync(join(dir, 'out/cli/index.js'), 'mutated-cli\n')
    const mutatedVersion = await readLoftdArtifactIdentity(dir)
    expect(mutatedVersion).not.toBe(readVersion)
  })
})

it('invalidates an existing slot when the visual guide changes', async () => {
  const dir = seedStandaloneSlot('darwin-arm64')
  const before = await readLoftdArtifactIdentity(dir)
  writeFileSync(
    join(dir, 'native-chat-visuals', 'skills', 'agent-loft-chat-visuals', 'SKILL.md'),
    'changed'
  )
  expect(await readLoftdArtifactIdentity(dir)).not.toEqual(before)
})
