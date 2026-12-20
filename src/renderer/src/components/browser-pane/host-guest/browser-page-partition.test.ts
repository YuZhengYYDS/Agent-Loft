import { describe, expect, it } from 'vitest'
import { LEGACY_PARTITION_NAME_PREFIX } from '../../../../../shared/legacy/orca-persisted-names'
import { resolveBrowserPagePartition } from './browser-page-partition'

const resolve = (sessionPartition: string): string =>
  resolveBrowserPagePartition({
    sessionProfileId: null,
    sessionPartition,
    localProfiles: [],
    mirroredProfiles: [],
    activeOrcaProfileId: null
  })

describe('resolveBrowserPagePartition', () => {
  it('mounts a 1.7.x host or peer partition under the name this build admits', () => {
    const route = `browser-v1-${'a'.repeat(64)}`
    expect(resolve(`${LEGACY_PARTITION_NAME_PREFIX}browser`)).toBe('persist:loft-browser')
    expect(resolve(`${LEGACY_PARTITION_NAME_PREFIX}${route}`)).toBe(`persist:loft-${route}`)
    expect(resolve('persist:loft-browser-session-p1')).toBe('persist:loft-browser-session-p1')
  })
})
