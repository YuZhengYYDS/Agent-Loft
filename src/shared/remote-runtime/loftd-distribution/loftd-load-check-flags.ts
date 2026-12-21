import {
  LEGACY_LOFTD_SMOKE_LOAD_CHECK_FLAG,
  LEGACY_LOFTD_STRUCTURED_PROVIDER_LOAD_CHECK_FLAG
} from '../../legacy/orca-persisted-names'

// Build scripts start the freshly built bundle with the new flags; the entry point also accepts the old ones.
export const LOFTD_SMOKE_LOAD_CHECK_FLAGS: readonly string[] = [
  '--loftd-smoke-load-check',
  LEGACY_LOFTD_SMOKE_LOAD_CHECK_FLAG
]
export const LOFTD_STRUCTURED_PROVIDER_LOAD_CHECK_FLAGS: readonly string[] = [
  '--loftd-structured-provider-load-check',
  LEGACY_LOFTD_STRUCTURED_PROVIDER_LOAD_CHECK_FLAG
]
