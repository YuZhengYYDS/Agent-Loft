import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { pluginMarketplaceListingSchema } from '../../../shared/plugins/catalog/plugin-marketplace'
import type { PluginLockEntry } from '../../../shared/plugins/installation/plugin-install-lockfile'
import { getPluginsDataDir } from '../discovery/plugin-discovery'
import { marketplaceInstallOf } from './plugin-marketplace-install-origin'
import { rekeyPluginMarketplaceSources } from './plugin-marketplace-source-rekey'
import {
  legacyMarketplaceSourceId,
  marketplaceSourceId,
  PluginMarketplaceStore
} from './plugin-marketplace-store'

const source = { kind: 'git' as const, url: 'https://example.com/team/catalog.git', ref: 'main' }
const legacyId = legacyMarketplaceSourceId(source)
const newId = marketplaceSourceId(source)

describe('1.8.0/plugin-marketplace-ids', () => {
  let userData: string
  let root: string

  // The layout 1.7.x left: sources.json and the snapshot keyed by the old-domain id.
  beforeEach(async () => {
    userData = mkdtempSync(join(tmpdir(), 'loft-marketplace-rekey-'))
    root = join(getPluginsDataDir(userData), 'marketplaces')
    mkdirSync(root, { recursive: true })
    writeFileSync(
      join(root, 'sources.json'),
      JSON.stringify({ schemaVersion: 1, sources: [{ id: legacyId, source, addedAt: 1 }] })
    )
    await new PluginMarketplaceStore(getPluginsDataDir(userData)).writeSnapshot({
      source: { id: legacyId, source, addedAt: 1 },
      marketplaceCommit: 'a'.repeat(40),
      marketplace: pluginMarketplaceListingSchema.parse({
        name: 'Team',
        owner: 'team',
        plugins: [
          {
            id: 'team.demo',
            categories: [],
            source: { kind: 'git', url: 'https://example.com/team/demo.git', ref: 'main' }
          }
        ]
      })
    })
  })

  afterEach(() => {
    rmSync(userData, { recursive: true, force: true })
  })

  async function expectAttached(): Promise<void> {
    const store = new PluginMarketplaceStore(getPluginsDataDir(userData))
    expect((await store.listSources()).map((each) => each.id)).toEqual([newId])
    expect((await store.readSnapshot(newId))?.marketplace.plugins.map((p) => p.id)).toEqual([
      'team.demo'
    ])
    expect(readdirSync(join(root, 'snapshots'))).toEqual([`${newId}.v2.json`])
    // A plugin installed from this catalog finds its source again, so auto-update still sees it.
    const lockEntry = {
      source: {
        kind: 'marketplace',
        marketplace: { url: source.url, ref: source.ref, resolvedCommit: 'a'.repeat(40) },
        plugin: { url: 'https://example.com/team/demo.git', ref: 'main' }
      }
    } as unknown as PluginLockEntry
    expect(marketplaceInstallOf(lockEntry)?.sourceId).toBe(newId)
  }

  it('re-keys sources and snapshots, and a second run changes nothing', async () => {
    expect(rekeyPluginMarketplaceSources(userData)).toEqual([{ from: legacyId, to: newId }])
    await expectAttached()
    expect(rekeyPluginMarketplaceSources(userData)).toEqual([])
    await expectAttached()
  })

  it('leaves the 1.7.x files intact when it stops before sources.json, then finishes', async () => {
    const crashAtCommit = (path: string, text: string): void => {
      if (path.endsWith('sources.json')) {
        throw new Error('crashed before the commit point')
      }
      writeFileSync(path, text)
    }
    expect(() => rekeyPluginMarketplaceSources(userData, crashAtCommit)).toThrow()
    expect(JSON.parse(readFileSync(join(root, 'sources.json'), 'utf8')).sources[0].id).toBe(
      legacyId
    )
    expect(readdirSync(join(root, 'snapshots'))).toContain(`${legacyId}.v2.json`)

    expect(rekeyPluginMarketplaceSources(userData)).toEqual([{ from: legacyId, to: newId }])
    await expectAttached()
  })
})
