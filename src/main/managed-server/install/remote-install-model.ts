// Each install model owns its namespace; GC must never delete another model's live directories.
import {
  relayArtifactFilenames,
  RELAY_INSTALL_COMPLETE_FILENAME,
  RELAY_VERSION_FILENAME
} from '../../ssh/legacy-relay/endpoints/relay-install-artifacts'
import {
  loftdArtifactFilenames,
  LOFTD_INSTALL_COMPLETE_FILENAME,
  ORCAD_RUNTIMES_DIRNAME,
  LOFTD_VERSION_FILENAME
} from '../../../shared/remote-runtime/loftd-distribution/loftd-artifacts'
import { loftdStandaloneArtifactFilenames } from '../../../shared/remote-runtime/loftd-distribution/loftd-standalone-artifacts'
import {
  isWindowsRemoteHost,
  type RemoteHostPlatform
} from '../../ssh/remote-host/ssh-remote-platform'
import { LEGACY_SERVER_SLOT_PREFIX } from '../../../shared/legacy/orca-persisted-names'
import { LOFT_HOST_INSTALL_NAMES } from '../../../shared/loft-persisted-names'
import { LEGACY_LOFTD_REMOTE_DIR, LOFTD_REMOTE_DIR, RELAY_REMOTE_DIR } from './remote-install-root'

type RemoteInstallModelId = 'relay' | 'orcad'

export type RemoteInstallModel = {
  readonly id: RemoteInstallModelId
  /** Folder under the remote home that holds this model's version dirs. */
  readonly remoteDir: string
  /** Leading segment of every version dir: `<dirPrefix>-<fullVersion>`. */
  readonly dirPrefix: string
  /** npm package name written into the remote `package.json` for native deps. */
  readonly nativeDepsPackageName: string
  readonly versionFilename: string
  readonly installCompleteFilename: string
  /** Files whose absence means a torn install, so the probe forces a re-deploy. */
  requiredArtifacts(host: RemoteHostPlatform, target?: string): string[]
}

export const RELAY_INSTALL_MODEL: RemoteInstallModel = {
  id: 'relay',
  remoteDir: RELAY_REMOTE_DIR,
  dirPrefix: 'relay',
  nativeDepsPackageName: 'orca-relay',
  versionFilename: RELAY_VERSION_FILENAME,
  installCompleteFilename: RELAY_INSTALL_COMPLETE_FILENAME,
  requiredArtifacts: (host) => relayArtifactFilenames(isWindowsRemoteHost(host))
}

export const ORCAD_INSTALL_MODEL: RemoteInstallModel = {
  id: 'orcad',
  remoteDir: LOFTD_REMOTE_DIR,
  dirPrefix: LOFT_HOST_INSTALL_NAMES.slotPrefix,
  nativeDepsPackageName: 'loft-loftd',
  versionFilename: LOFTD_VERSION_FILENAME,
  installCompleteFilename: LOFTD_INSTALL_COMPLETE_FILENAME,
  // Pass the full target when known so non-compat Linux glibc slots require bin/orca-terminal-host.
  requiredArtifacts: (host, target) =>
    loftdArtifactFilenames(target ?? `${host.os}-${host.arch}`, [])
}

/** 1.7.x slots, read only to stop, verify or restart such a host's server while taking it over. */
export const LEGACY_LOFTD_INSTALL_MODEL: RemoteInstallModel = {
  ...ORCAD_INSTALL_MODEL,
  remoteDir: LEGACY_LOFTD_REMOTE_DIR,
  dirPrefix: LEGACY_SERVER_SLOT_PREFIX
}

export const LOFTD_STANDALONE_INSTALL_MODEL: RemoteInstallModel = {
  ...ORCAD_INSTALL_MODEL,
  requiredArtifacts: (host, target) =>
    loftdStandaloneArtifactFilenames(target ?? `${host.os}-${host.arch}`, [])
}

export const REMOTE_INSTALL_MODELS: readonly RemoteInstallModel[] = [
  RELAY_INSTALL_MODEL,
  ORCAD_INSTALL_MODEL
]

// This pattern also runs in awk ERE and PowerShell; use their shared [0-9] syntax.
const VERSION_PATTERN = String.raw`v?[0-9]+\.[0-9]+\.[0-9]+(\+[0-9a-f]+)?`

// Surface interrupted-GC tombstones in listings so later passes can finish deletion.
const TOMBSTONE_PATTERN = String.raw`\.gc-tombstone\.[0-9]+\.[0-9]+`

// Prefixes enter host globs, regexes and shell literals; reject metacharacters before interpolation.
function assertSafeDirPrefix(dirPrefix: string): void {
  if (!/^[a-z][a-z0-9-]*$/.test(dirPrefix)) {
    throw new Error(`Unsafe remote install dir prefix: ${JSON.stringify(dirPrefix)}`)
  }
}

export function remoteInstallDirName(model: RemoteInstallModel, fullVersion: string): string {
  assertSafeDirPrefix(model.dirPrefix)
  return `${model.dirPrefix}-${fullVersion}`
}

export function remoteInstallVersionDirRegex(model: RemoteInstallModel): RegExp {
  assertSafeDirPrefix(model.dirPrefix)
  return new RegExp(`^${model.dirPrefix}-(${VERSION_PATTERN})$`)
}

export function remoteInstallGcTombstoneRegex(model: RemoteInstallModel): RegExp {
  assertSafeDirPrefix(model.dirPrefix)
  return new RegExp(`^${model.dirPrefix}-(${VERSION_PATTERN})${TOMBSTONE_PATTERN}$`)
}

export function remoteInstallListingRegexSource(model: RemoteInstallModel): string {
  assertSafeDirPrefix(model.dirPrefix)
  return `^${model.dirPrefix}-(${VERSION_PATTERN})(${TOMBSTONE_PATTERN})?$`
}

export function remoteInstallDirOwner(dirName: string): RemoteInstallDirOwner | null {
  if (dirName === ORCAD_RUNTIMES_DIRNAME) {
    return 'runtimes'
  }
  for (const model of REMOTE_INSTALL_MODELS) {
    if (new RegExp(remoteInstallListingRegexSource(model)).test(dirName)) {
      return model.id
    }
  }
  return null
}

export function remoteInstallGcPermits(model: RemoteInstallModel, dirName: string): boolean {
  return remoteInstallDirOwner(dirName) === model.id
}

// Only runtime-store GC may collect shared runtimes; version-directory models cannot own them.
type RemoteInstallDirOwner = RemoteInstallModelId | 'runtimes'

type RemoteInstallInventory = Record<RemoteInstallDirOwner | 'unknown', string[]>

export function inventoryRemoteInstallDirs(dirNames: readonly string[]): RemoteInstallInventory {
  const inventory: RemoteInstallInventory = { relay: [], orcad: [], runtimes: [], unknown: [] }
  for (const name of dirNames) {
    const owner = remoteInstallDirOwner(name)
    if (owner) {
      inventory[owner].push(name)
    } else {
      inventory.unknown.push(name)
    }
  }
  return inventory
}
