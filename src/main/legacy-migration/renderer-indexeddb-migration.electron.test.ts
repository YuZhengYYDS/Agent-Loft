import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { runElectronFixture } from '../browser/electron-fixtures/electron-fixture-run'
import { buildPopupIdentityProbe } from '../browser/electron-fixtures/popup-identity-electron-probe'

const root = mkdtempSync(join(tmpdir(), 'loft-indexeddb-migration-'))
afterAll(() => rmSync(root, { recursive: true, force: true }))

describe('IndexedDB databases move to their 1.8.0 names in real Chromium', () => {
  // Builds a page bundle and launches a hidden Electron.
  it('copies every store and record, survives crashes and reruns, and removes the old one', async () => {
    mkdirSync(join(root, 'home'), { recursive: true })
    await buildPopupIdentityProbe(
      root,
      join(process.cwd(), 'src/renderer/src/legacy-migration/testing/indexeddb-migration-probe.ts'),
      'probe.js',
      true
    )
    const run = await runElectronFixture(
      join(import.meta.dirname, 'testing/renderer-indexeddb-migration-electron-fixture.ts'),
      { HOME: join(root, 'home'), LOFT_INDEXEDDB_PROBE_DIR: root },
      { isolatedEnvironment: true }
    )
    expect(run.code, `${run.stdout}\n${run.stderr}`).toBe(0)
    const draftsMarker = JSON.stringify(['1.8.0/indexeddb/loft-native-chat-composer-drafts'])
    expect(run.output).toEqual({
      copy: {
        sameContent: true,
        version: 3,
        databases: ['loft-native-chat-composer-drafts'],
        marker: draftsMarker
      },
      rerun: { unchanged: true },
      crashDuringCopy: { replacedPartialCopy: true },
      crashBeforeOldRemoved: { keptNew: true, databases: ['loft-native-chat-composer-drafts'] },
      nothingToMove: { databases: [], marker: draftsMarker },
      deviceKeys: {
        opened: 'loft-web-device-keys',
        databases: ['loft-web-device-keys'],
        canSign: true,
        extractable: false,
        marker: JSON.stringify(['1.8.0/indexeddb/loft-web-device-keys'])
      }
    })
  }, 120_000)
})
