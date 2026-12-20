import { createHash } from 'node:crypto'
import {
  LEGACY_BROWSER_ROUTE_BINDING_DOMAIN,
  LEGACY_BROWSER_ROUTE_PARTITION_DOMAIN,
  LEGACY_BROWSER_ROUTE_PROFILE_COMPONENT,
  LEGACY_BROWSER_ROUTE_SCOPE_DOMAIN
} from '../../../../shared/legacy/orca-persisted-names'
import {
  BROWSER_ROUTE_PARTITION_PREFIX,
  ROUTE_PARTITION_PATTERN
} from '../../../../shared/browser/loft-partition-names'
import { LEGACY_IDENTITY_TAGS } from '../identity/browser-route-identity-tags'

const MAX_IDENTITY_LENGTH = 512
const PARTITION_IDENTITY_VERSION = 1
const BROWSER_ROUTE_PARTITION_RE = ROUTE_PARTITION_PATTERN

/** `legacy` re-derives the names 1.7.x gave a jar, only to find one it left. */
export type BrowserRouteNaming = 'current' | 'legacy'

const DOMAINS = {
  current: {
    partition: 'agent-loft-browser-route-partition',
    binding: 'agent-loft-browser-route-partition-binding',
    scope: 'agent-loft-browser-route-partition-scope',
    profile: 'agent-loft-profile'
  },
  legacy: {
    partition: LEGACY_BROWSER_ROUTE_PARTITION_DOMAIN,
    binding: LEGACY_BROWSER_ROUTE_BINDING_DOMAIN,
    scope: LEGACY_BROWSER_ROUTE_SCOPE_DOMAIN,
    profile: LEGACY_BROWSER_ROUTE_PROFILE_COMPONENT
  }
} as const

export type BrowserRoutePartitionIdentity = Readonly<{
  loftProfileId: string
  browserProfileId: string
  authorityConnectionIdentity: string
  executionHostIdentity: string
}>

export type DerivedBrowserRoutePartition = Readonly<{
  partition: string
  bindingFingerprint: string
}>

export function deriveBrowserRoutePartition(
  identity: BrowserRoutePartitionIdentity,
  naming: BrowserRouteNaming = 'current'
): DerivedBrowserRoutePartition {
  const domains = DOMAINS[naming]
  const components = [
    [domains.profile, identity.loftProfileId],
    ['browser-profile', identity.browserProfileId],
    ['authority-connection', identity.authorityConnectionIdentity],
    ['execution-host', identity.executionHostIdentity]
  ] as const
  for (const [, value] of components) {
    if (
      typeof value !== 'string' ||
      value.length === 0 ||
      Buffer.byteLength(value, 'utf8') > MAX_IDENTITY_LENGTH
    ) {
      throw new Error('browser_route_partition_identity_invalid')
    }
  }

  return {
    partition: `${BROWSER_ROUTE_PARTITION_PREFIX}${PARTITION_IDENTITY_VERSION}-${digest([
      domains.partition,
      PARTITION_IDENTITY_VERSION,
      ...components
    ])}`,
    bindingFingerprint: digest([domains.binding, PARTITION_IDENTITY_VERSION, ...components])
  }
}

// Current scope → its 1.7.x scope, which identities built from that scope nest.
const legacyScopes = new Map<string, string>()

function storageScope(naming: BrowserRouteNaming, loftProfileId: string, owner: unknown): string {
  const domains = DOMAINS[naming]
  return digest([
    domains.scope,
    PARTITION_IDENTITY_VERSION,
    [domains.profile, loftProfileId],
    owner
  ])
}

function rememberedScope(loftProfileId: string, owner: unknown): string {
  const current = storageScope('current', loftProfileId, owner)
  legacyScopes.set(current, storageScope('legacy', loftProfileId, owner))
  return current
}

// Lifecycle ownership must remain derivable without a live connection.
export function deriveBrowserRoutePartitionStorageScope(
  scope: { loftProfileId: string; environmentId: string },
  naming: BrowserRouteNaming = 'current'
): string {
  const owner = ['environment', scope.environmentId]
  return naming === 'legacy'
    ? storageScope('legacy', scope.loftProfileId, owner)
    : rememberedScope(scope.loftProfileId, owner)
}

// Use a distinct digest domain for direct SSH ownership, independent of paired environments.
export function deriveLocalSshBrowserRoutePartitionStorageScope(
  scope: { loftProfileId: string; targetId: string },
  naming: BrowserRouteNaming = 'current'
): string {
  const owner = ['local-ssh-target', scope.targetId]
  return naming === 'legacy'
    ? storageScope('legacy', scope.loftProfileId, owner)
    : rememberedScope(scope.loftProfileId, owner)
}

/** Both scopes an owner's jars may carry: the current one and the one 1.7.x bound them under. */
export function browserRoutePartitionStorageScopes(
  derive: (naming: BrowserRouteNaming) => string
): string[] {
  return [derive('current'), derive('legacy')]
}

/** The identity as 1.7.x spelled it: its tags, and any storage scope it nests, in 1.7.x form. */
export function legacyBrowserRoutePartitionIdentity(
  identity: BrowserRoutePartitionIdentity
): BrowserRoutePartitionIdentity {
  return {
    ...identity,
    authorityConnectionIdentity: legacyIdentityString(identity.authorityConnectionIdentity),
    executionHostIdentity: legacyIdentityString(identity.executionHostIdentity)
  }
}

function legacyIdentityString(value: string): string {
  let parsed: unknown
  try {
    parsed = JSON.parse(value)
  } catch {
    return value
  }
  const tag = Array.isArray(parsed) ? LEGACY_IDENTITY_TAGS.get(parsed[0]) : undefined
  if (!Array.isArray(parsed) || tag === undefined) {
    return value
  }
  return JSON.stringify(
    parsed.map((part: unknown, index) =>
      index === 0 ? tag : typeof part === 'string' ? (legacyScopes.get(part) ?? part) : part
    )
  )
}

/** The 1.7.x jar of this identity, when the binding file still holds it under its exact name. */
export function findLegacyBrowserRoutePartition(
  identity: BrowserRoutePartitionIdentity,
  fingerprintOf: (partition: string) => string | null
): DerivedBrowserRoutePartition | null {
  const legacy = deriveBrowserRoutePartition(
    legacyBrowserRoutePartitionIdentity(identity),
    'legacy'
  )
  return fingerprintOf(legacy.partition) === legacy.bindingFingerprint ? legacy : null
}

export function isBrowserRoutePartition(value: string): boolean {
  return BROWSER_ROUTE_PARTITION_RE.test(value)
}

function digest(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value), 'utf8').digest('hex')
}
