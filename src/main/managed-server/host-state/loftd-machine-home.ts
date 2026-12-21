// Shared-home hosts need per-machine state and runtime GC: a PID can prove ownership only on the machine that issued it (#29059).
import { LOFT_HOST_INSTALL_NAMES } from '../../../shared/loft-persisted-names'
import { quotePosixShell } from '../../../shared/shell/launch/shell-argument-quoting'
import { sliceAtCodeUnitLimit } from '../../../shared/text/surrogate-safe-text-slice'
import { LOFTD_REMOTE_DIR } from '../install/remote-install-root'
import { loftdHostLayoutNames, type LoftdHostLayout } from '../install/loftd-host-layout'
import {
  machineKeyOf,
  namedMachineHome,
  ORCAD_MACHINE_NAME_PROBE,
  parseLoftdMachineNameProbe
} from './loftd-machine-name-home'
import { LOFTD_ACTIVATION_FILENAME } from '../activation/loftd-activation-record'
import { parseDarwinPlatformUuid } from '../../persistence/profile-state/access/profile-state-access-identity'
import {
  joinRemotePath,
  normalizeRemoteHome,
  validateRemoteHome,
  type RemoteHostPlatform
} from '../../ssh/remote-host/ssh-remote-platform'

export const ORCAD_MACHINE_CLAIM_FILENAME = LOFT_HOST_INSTALL_NAMES.machineClaim
export const ORCAD_MACHINE_HOMES_DIRNAME = 'hosts'
export const LOFTD_MACHINE_CLAIM_SCHEMA_VERSION = 1

const SECTION = '__ORCA_MACHINE_HOME_SECTION__'
const CLAIM_ABSENT = 'ABSENT'
const CLAIM_PRESENT = 'PRESENT'
const RECORD_MAX_BYTES = 4096
const ACCESS_DIR = '.profile-state-access'
const INSTALLED = 'INSTALLED'
const LEGACY_CLAIM = 'LEGACY_CLAIM'
// Unknown filesystem types may be shared; recognize only proven local disk types.
const LOCAL_FILESYSTEM_TYPES = new Set([
  'ext2/ext3',
  'ext4',
  'xfs',
  'btrfs',
  'zfs',
  'bcachefs',
  'f2fs',
  'jfs',
  'reiserfs',
  'nilfs',
  'tmpfs',
  'ramfs',
  'overlayfs',
  'ecryptfs',
  'msdos',
  'vfat',
  'exfat',
  'hfsplus'
])

type LoftdMachineIdentity = {
  /** Path-safe hash; raw machine identity is not persisted in the claim. */
  key: string
  /** Match the identity recorded by profile-state owners. */
  machineIdentity: string
  hostname: string | null
}

type LoftdMachineClaimRead =
  | { state: 'absent' }
  | { state: 'present'; machineKey: string }
  | { state: 'unreadable'; reason: string }

export type LoftdMachineHomeProbe = {
  loginHome: string
  identity: LoftdMachineIdentity | null
  claim: LoftdMachineClaimRead
  /** Include live and crashed owners when attributing shared-home state. */
  dataRootOwners: readonly {
    host: string | null
    machineIdentity: string | null
  }[]
  machineHomeKeys: readonly string[]
  /** The claim was read from a 1.7.x install's root; the new root has none yet. */
  claimInLegacyRoot: boolean
  loginHomeInstalled: boolean
  /** Local disks cannot belong to another machine's live server. */
  homeOnLocalDisk: boolean
  /** Raw AGENT_LOFT_MACHINE_NAME; invalid names refuse rather than fall back silently. */
  machineName: string | null
}

export type LoftdMachineHomeDecision =
  | { kind: 'login-home' }
  | { kind: 'claim'; machineKey: string }
  | { kind: 'machine-home'; machineKey: string }
  /** Shared pre-claim installs require attribution before takeover. */
  | { kind: 'unresolved'; machineKey: string; cause: LoftdMachineOwnershipUnresolvedCause }

export type LoftdMachineOwnershipUnresolvedCause = 'stopped-install' | 'unattributed-owner'

/** Probe home ownership once, using the same machine identity sources as profile-state access. */
export function loftdMachineHomeProbeCommand(host: RemoteHostPlatform): string {
  // Until a 1.8.0 desktop moves it, a 1.7.x install's claim and homes still decide placement.
  const at = (layout: LoftdHostLayout, name: string): string =>
    `"$HOME"/${quotePosixShell(`${loftdHostLayoutNames(layout).remoteDir}/${name}`)}`
  const legacy = loftdHostLayoutNames('legacy')
  const newClaim = at('loft', ORCAD_MACHINE_CLAIM_FILENAME)
  const claim = '"$c"'
  // Login-home owners: 1.8.0 servers serve from the new dot folder, older ones from the 1.7.x one.
  const access = (layout: LoftdHostLayout): string =>
    `"$HOME"/${quotePosixShell(`${loftdHostLayoutNames(layout).dataDir}/${ACCESS_DIR}`)}`
  const homes = `${at('loft', ORCAD_MACHINE_HOMES_DIRNAME)} ${at('legacy', ORCAD_MACHINE_HOMES_DIRNAME)}`
  const installed = `{ [ -e ${at('loft', LOFTD_ACTIVATION_FILENAME)} ] || [ -e ${at('legacy', legacy.activationRecord)} ]; }`
  return [
    `c=${newClaim}; { [ -e "$c" ] || [ -L "$c" ]; } || c=${at('legacy', legacy.machineClaim)};`,
    `printf '%s\\n' "$HOME"; echo ${SECTION};`,
    host.os === 'darwin'
      ? // Try PATH first for relocated host tools before the standard macOS location.
        '{ ioreg -rd1 -c IOPlatformExpertDevice 2>/dev/null ||' +
        ' /usr/sbin/ioreg -rd1 -c IOPlatformExpertDevice 2>/dev/null; } | grep IOPlatformUUID;'
      : 'cat /etc/machine-id 2>/dev/null;',
    `echo; echo ${SECTION}; uname -n 2>/dev/null; echo;`,
    `${ORCAD_MACHINE_NAME_PROBE} echo ${SECTION};`,
    // Full disks can leave an empty claim; publication can replace it.
    `[ "$c" = ${newClaim} ] || echo ${LEGACY_CLAIM};`,
    `if { [ ! -e ${claim} ] && [ ! -L ${claim} ]; } || { [ -f ${claim} ] && [ ! -s ${claim} ]; };`,
    `then echo ${CLAIM_ABSENT};`,
    `elif [ -f ${claim} ]; then echo ${CLAIM_PRESENT}; head -c ${RECORD_MAX_BYTES} ${claim}; echo;`,
    `else echo UNREADABLE; fi; echo ${SECTION};`,
    `for f in ${(['loft', 'legacy'] as const).map((l) => `${access(l)}/participants/*/*.owner ${access(l)}/maintenance/*.owner`).join(' ')}; do`,
    `[ -f "$f" ] && { head -c ${RECORD_MAX_BYTES} "$f"; echo; }; done; echo ${SECTION};`,
    `ls -1 ${homes} 2>/dev/null; echo ${SECTION};`,
    `${installed} && echo ${INSTALLED}; echo ${SECTION};`,
    // BSD stat -f has different semantics; macOS uses df device source instead.
    host.os === 'darwin' ? '' : `stat -f -c %T "$HOME" 2>/dev/null; echo ${SECTION};`,
    `df -P "$HOME" 2>/dev/null | tail -n 1; true`
  ].join(' ')
}

export function parseLoftdMachineHomeProbe(
  output: string,
  host: RemoteHostPlatform
): LoftdMachineHomeProbe {
  const sections = output.split(new RegExp(`^${SECTION}$`, 'mu'))
  if (sections.length !== (host.os === 'darwin' ? 8 : 9)) {
    throw new Error('orcad machine-home probe returned no verifiable answer')
  }
  const [homeRaw, machineRaw, hostnameRaw, claimRaw, ownersRaw, homesRaw, installedRaw] = sections
  const filesystemType = host.os === 'darwin' ? '' : sections[7].trim()
  const dfSource = sections.at(-1)?.trim().split(/\s+/u)[0] ?? ''
  const hostnameLines = hostnameRaw.split('\n').map((line) => line.trim())
  const loginHome = normalizeRemoteHome(homeRaw, host)
  if (!validateRemoteHome(loginHome, host)) {
    throw new Error(`Remote home is not a valid path: ${sliceAtCodeUnitLimit(loginHome, 100)}`)
  }
  return {
    loginHome,
    identity: loftdMachineIdentity(
      host,
      machineRaw.trim(),
      hostnameLines.find((line) => line && !line.startsWith('AGENT_LOFT_')) ?? ''
    ),
    claim: parseClaimSection(claimRaw.trim().replace(LEGACY_CLAIM_LINE, '')),
    claimInLegacyRoot: LEGACY_CLAIM_LINE.test(claimRaw.trim()),
    dataRootOwners: ownersRaw
      .split('\n')
      .map((line) => parseOwnerLine(line.trim()))
      .filter((owner) => owner !== null),
    machineHomeKeys: homesRaw
      .split('\n')
      .map((name) => name.trim())
      .filter((name) => /^[a-f0-9]{16}$/u.test(name)),
    loginHomeInstalled: installedRaw.trim() === INSTALLED,
    // Without a filesystem type, only a device source proves local storage.
    homeOnLocalDisk: filesystemType
      ? LOCAL_FILESYSTEM_TYPES.has(filesystemType)
      : dfSource.startsWith('/dev/'),
    ...parseLoftdMachineNameProbe(hostnameLines)
  }
}

/** Prefer stable Linux machine-id or macOS hardware UUID over hostnames; missing identity retains login-home fallback. */
export function loftdMachineIdentity(
  host: RemoteHostPlatform,
  machineRaw: string,
  hostnameRaw: string
): LoftdMachineIdentity | null {
  const machineIdentity =
    host.os === 'darwin'
      ? parseDarwinPlatformUuid(machineRaw)
      : /^[a-f0-9]{32}$/u.test(machineRaw) && !/^0+$/u.test(machineRaw)
        ? machineRaw
        : null
  if (!machineIdentity) {
    return null
  }
  const key = machineKeyOf(`${host.os}:${machineIdentity}`)
  const hostname = /^[\x21-\x7e]{1,255}$/u.test(hostnameRaw) ? hostnameRaw : null
  return { key, machineIdentity, hostname }
}

const LEGACY_CLAIM_LINE = new RegExp(`^${LEGACY_CLAIM}\\n`, 'u')

function parseClaimSection(raw: string): LoftdMachineClaimRead {
  if (raw === CLAIM_ABSENT) {
    return { state: 'absent' }
  }
  if (!raw.startsWith(CLAIM_PRESENT)) {
    return { state: 'unreadable', reason: 'the claim is not a regular file' }
  }
  return parseLoftdMachineClaim(raw.slice(CLAIM_PRESENT.length).trim())
}

export function parseLoftdMachineClaim(raw: string): LoftdMachineClaimRead {
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return { state: 'unreadable', reason: 'the claim is not JSON' }
  }
  if (
    typeof parsed === 'object' &&
    parsed !== null &&
    'schemaVersion' in parsed &&
    parsed.schemaVersion === LOFTD_MACHINE_CLAIM_SCHEMA_VERSION &&
    'machineKey' in parsed &&
    typeof parsed.machineKey === 'string' &&
    /^[a-f0-9]{16}$/u.test(parsed.machineKey)
  ) {
    return { state: 'present', machineKey: parsed.machineKey }
  }
  return { state: 'unreadable', reason: 'the claim has an unknown shape' }
}

function parseOwnerLine(line: string): LoftdMachineHomeProbe['dataRootOwners'][number] | null {
  if (!line.startsWith('{')) {
    return null
  }
  try {
    const owner: unknown = JSON.parse(line)
    if (typeof owner !== 'object' || owner === null) {
      return null
    }
    return {
      host: 'host' in owner && typeof owner.host === 'string' ? owner.host : null,
      machineIdentity:
        'machineIdentity' in owner && typeof owner.machineIdentity === 'string'
          ? owner.machineIdentity
          : null
    }
  } catch {
    // Malformed owner records cannot prove a foreign machine owns the home.
    return null
  }
}

function ownerMachine(
  owner: LoftdMachineHomeProbe['dataRootOwners'][number],
  identity: LoftdMachineIdentity,
  host: RemoteHostPlatform
): 'this' | 'foreign' | 'unknown' {
  if (owner.machineIdentity) {
    return owner.machineIdentity.toLowerCase() === identity.machineIdentity ? 'this' : 'foreign'
  }
  // Older owners lack machine identity, leaving only weaker hostname evidence.
  if (!owner.host || !identity.hostname) {
    return 'unknown'
  }
  if (owner.host === identity.hostname) {
    return 'this'
  }
  // Network changes rename Macs, so differing hostnames cannot prove foreign ownership.
  return host.os === 'darwin' ? 'unknown' : 'foreign'
}

/** Keep established machine homes stable; refuse ambiguous prior owners or unreadable claims before risking another machine's state. */
export function decideLoftdMachineHome(
  probe: LoftdMachineHomeProbe,
  host: RemoteHostPlatform
): LoftdMachineHomeDecision {
  const { identity, claim } = probe
  // An explicit name never shares state by machine identity, which clones copy.
  if (probe.machineName) {
    return namedMachineHome(host, probe.machineName)
  }
  if (!identity) {
    return { kind: 'login-home' }
  }
  if (claim.state === 'unreadable') {
    throw new Error(
      `orcad cannot tell which machine owns ${LOFTD_REMOTE_DIR}/${ORCAD_MACHINE_CLAIM_FILENAME}: ${claim.reason}`
    )
  }
  if (claim.state === 'present') {
    return claim.machineKey === identity.key
      ? { kind: 'login-home' }
      : { kind: 'machine-home', machineKey: identity.key }
  }
  const owners = probe.dataRootOwners.map((owner) => ownerMachine(owner, identity, host))
  if (probe.machineHomeKeys.includes(identity.key) || owners.includes('foreign')) {
    return { kind: 'machine-home', machineKey: identity.key }
  }
  if (probe.homeOnLocalDisk) {
    return { kind: 'claim', machineKey: identity.key }
  }
  // Unknown ownership could admit a second writer whose PIDs are judged on the wrong host.
  if (owners.includes('unknown')) {
    return { kind: 'unresolved', machineKey: identity.key, cause: 'unattributed-owner' }
  }
  return probe.loginHomeInstalled && owners.length === 0
    ? { kind: 'unresolved', machineKey: identity.key, cause: 'stopped-install' }
    : { kind: 'claim', machineKey: identity.key }
}

export function loftdMachineHomeDir(
  host: RemoteHostPlatform,
  loginHome: string,
  machineKey: string,
  layout?: LoftdHostLayout
): string {
  return joinRemotePath(
    host,
    loginHome,
    loftdHostLayoutNames(layout).remoteDir,
    ORCAD_MACHINE_HOMES_DIRNAME,
    machineKey
  )
}

/** Keep data roots shallow beside the login home's dot folder so long shared-home paths fit Unix socket limits. */
export function loftdMachineDataRoot(
  host: RemoteHostPlatform,
  loginHome: string,
  machineKey: string | null,
  layout?: LoftdHostLayout
): string {
  const names = loftdHostLayoutNames(layout)
  return joinRemotePath(
    host,
    loginHome,
    machineKey === null ? names.dataDir : `${names.machineDataDirPrefix}${machineKey.slice(0, 8)}`
  )
}
