// @vitest-environment happy-dom
import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import type { PluginHostListEntry } from '../../../../../shared/plugins/plugin-list-entry'
import type {
  PluginMarketplaceHostListing,
  PluginMarketplaceHostSourceState
} from '../../../../../preload/api/plugins/plugin-host-api'
import {
  buildPluginListEntries,
  isVerifiedBundledPlugin,
  pluginListEntryFromInstalled
} from './plugin-list-entries'
import { PluginChips, pluginVerifiedSourceLabel } from './PluginChips'
import { pluginDetailSourceLabel } from '../page/PluginDetailPage'
import { installedPluginPresentation } from '../presentation/plugin-status-presentation'
import { pluginAuthor } from '../presentation/plugin-author'
import { pluginPublisherNotice } from '../presentation/plugin-publisher-trust'
import zh from '../../../i18n/locales/zh.json'

const BUNDLED_KEY = 'yuzhengyyds.agent-loft-github-vscode-theme'
const BUNDLED_HASH = '34c0ce56f8c16c01b52fcb7fc34c4abfd573de95e80300db152179ce83966260'
const OFFICIAL_CATALOG_URL = 'https://github.com/stablyai/agent-loft-plugins.git'

const BUNDLED_SOURCE: NonNullable<PluginHostListEntry['source']> = {
  kind: 'bundled',
  reference: `bundled:${BUNDLED_KEY}`,
  resolvedCommit: null,
  contentHash: BUNDLED_HASH
}

const OFFICIAL_CATALOG_SOURCE: PluginMarketplaceHostSourceState = {
  id: 'official',
  source: { kind: 'git', url: OFFICIAL_CATALOG_URL, ref: 'main' },
  addedAt: 1,
  official: true,
  stale: false,
  marketplace: {
    name: 'Official Catalog',
    owner: 'stablyai',
    resolvedCommit: 'a'.repeat(40),
    fetchedAt: 1
  }
}

const OFFICIAL_CATALOG_LISTING: PluginMarketplaceHostListing = {
  marketplaceSourceId: 'official',
  marketplaceName: 'Official Catalog',
  marketplaceOwner: 'stablyai',
  marketplaceCommit: 'a'.repeat(40),
  pluginKey: BUNDLED_KEY,
  source: { kind: 'git', url: OFFICIAL_CATALOG_URL, ref: 'main' },
  description: 'GitHub themes.',
  categories: ['themes'],
  official: true,
  bundled: true
}

function strictZhTranslate(key: string): string {
  const value = key.split('.').reduce<unknown>((cursor, segment) => {
    if (!cursor || typeof cursor !== 'object') {
      return undefined
    }
    return Object.getOwnPropertyDescriptor(cursor, segment)?.value
  }, zh)
  if (typeof value !== 'string') {
    throw new Error(`missing zh translation key: ${key}`)
  }
  return value
}

function makeBundledHostEntry(overrides: Partial<PluginHostListEntry>): PluginHostListEntry {
  return {
    pluginKey: BUNDLED_KEY,
    consentFingerprint: null,
    name: 'GitHub Themes for Agent Loft',
    version: '1.0.2',
    publisher: 'yuzhengyyds',
    status: 'idle',
    needsReconsent: false,
    isDev: false,
    official: true,
    bundled: true,
    capabilities: [],
    panels: [],
    commands: [],
    hasWorker: false,
    restarts: 0,
    source: BUNDLED_SOURCE,
    ...overrides
  }
}

afterEach(() => {
  cleanup()
})

describe('bundled plugin trust boundary in renderer', () => {
  const validBundled = makeBundledHostEntry({ status: 'idle' })
  const disabledBundled = makeBundledHostEntry({ status: 'disabled' })
  const intactInvalidBundled = makeBundledHostEntry({
    status: 'invalid',
    version: '1.0.1',
    error: 'This plugin uses the old plugin API (orca-plugin.json)'
  })
  const corruptPointerBundled = makeBundledHostEntry({
    status: 'invalid',
    version: '0.0.0',
    error: 'corrupt current-version pointer',
    bundled: true,
    official: false,
    source: undefined
  })

  it('requires host-verified bundled identity for verifiedSource, Bundled chip, and detail source label', () => {
    for (const plugin of [validBundled, disabledBundled, intactInvalidBundled]) {
      expect(isVerifiedBundledPlugin(plugin)).toBe(true)

      const entry = pluginListEntryFromInstalled(plugin, OFFICIAL_CATALOG_LISTING)
      expect(entry.verifiedSource).toEqual({ kind: 'bundled' })
      expect(pluginVerifiedSourceLabel(entry.verifiedSource)).toBeNull()
      expect(pluginDetailSourceLabel(entry)).toBe('Bundled with Agent Loft')
      expect(pluginDetailSourceLabel(entry, strictZhTranslate)).toBe('随 Agent Loft 附带')
      expect(pluginAuthor(entry)).toEqual({
        publisher: 'yuzhengyyds',
        catalog: null,
        provenance: 'bundled'
      })

      const { container, unmount } = render(<PluginChips entry={entry} />)
      expect(container.textContent).toContain('Bundled')
      expect(container.textContent).not.toContain('Unverified')
      expect(container.querySelector('[data-plugin-verified-source]')).toBeNull()
      unmount()
    }
  })

  it('marks corrupt/mismatched bundled pointers unverified with no Bundled chip or Bundled with Agent Loft provenance', () => {
    expect(isVerifiedBundledPlugin(corruptPointerBundled)).toBe(false)

    for (const listing of [null, OFFICIAL_CATALOG_LISTING]) {
      const entry = pluginListEntryFromInstalled(corruptPointerBundled, listing)
      expect(entry.official).toBe(false)
      expect(entry.verifiedSource).toEqual({ kind: 'unverified' })
      expect(pluginVerifiedSourceLabel(entry.verifiedSource)).toBe('Unverified')
      expect(pluginDetailSourceLabel(entry)).toBeNull()
      expect(pluginDetailSourceLabel(entry, strictZhTranslate)).toBeNull()
      expect(pluginAuthor(entry)).toEqual({
        publisher: 'yuzhengyyds',
        catalog: null,
        provenance: 'unknown'
      })
      expect(
        pluginPublisherNotice({
          official: entry.official,
          execution: null,
          types: null
        })
      ).toBe('code')

      const { container, unmount } = render(<PluginChips entry={entry} />)
      expect(container.textContent).toContain('Unverified')
      expect(container.textContent).not.toContain('Bundled')
      expect(container.querySelector('[data-plugin-verified-source="unverified"]')).not.toBeNull()
      unmount()
    }
  })

  it('projects distinct verifiedSource for valid vs corrupt bundled plugins in buildPluginListEntries', () => {
    const built = buildPluginListEntries(
      [validBundled, intactInvalidBundled, corruptPointerBundled],
      [OFFICIAL_CATALOG_LISTING],
      { sources: [OFFICIAL_CATALOG_SOURCE] }
    )
    const [validEntry, intactInvalidEntry, corruptEntry] = built.installed
    expect(validEntry?.verifiedSource).toEqual({ kind: 'bundled' })
    expect(intactInvalidEntry?.verifiedSource).toEqual({ kind: 'bundled' })
    expect(corruptEntry?.verifiedSource).toEqual({ kind: 'unverified' })
    expect(corruptEntry?.installCountEligible).toBe(false)
    expect(pluginDetailSourceLabel(validEntry!)).toBe('Bundled with Agent Loft')
    expect(pluginDetailSourceLabel(intactInvalidEntry!)).toBe('Bundled with Agent Loft')
    expect(pluginDetailSourceLabel(corruptEntry!)).toBeNull()
  })

  it('keeps removal protection (removable === false) across valid, intact invalid, and corrupt bundled plugins', () => {
    for (const plugin of [
      validBundled,
      disabledBundled,
      intactInvalidBundled,
      corruptPointerBundled
    ]) {
      const presentation = installedPluginPresentation(plugin, null, false, {
        updatedTo: null,
        needsReview: false
      })
      expect(presentation.removable).toBe(false)
    }
  })
})
