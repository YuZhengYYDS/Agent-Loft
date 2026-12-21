import {
  LOFTD_BUILD_TARGET_FILENAME,
  ORCAD_NODE_RUNTIME_DIR_PREFIX,
  ORCAD_NODE_RUNTIME_MARKER_FILENAME,
  ORCAD_NODE_RUNTIME_POSIX_EXECUTABLE,
  ORCAD_RUNTIMES_DIRNAME,
  loftdBunRuntimeFilename
} from '../../../shared/remote-runtime/loftd-distribution/loftd-artifacts'
import {
  LEGACY_LOFTD_SLOT_ENTRY_NAMES,
  LOFTD_SLOT_ENTRY_NAMES
} from '../../../shared/remote-runtime/loftd-distribution/loftd-slot-entry-names'
import { ORCAD_STANDALONE_POSIX_EXECUTABLE } from '../../../shared/remote-runtime/loftd-distribution/loftd-standalone-executable'
import { assertPosixLoftdHost } from './loftd-remote-host-support'
import { quotePosixShell } from '../../../shared/shell/launch/shell-argument-quoting'
import { joinRemotePath, type RemoteHostPlatform } from '../../ssh/remote-host/ssh-remote-platform'

// Assign the long slot path once to reduce command size on the wire.
function assignLoftdSlot(directory: string): string {
  return `loftd_slot=${quotePosixShell(directory.replace(/\/+$/, ''))}; `
}

// Rollback must still accept 1.7.x and legacy single-entry slots; standalone binaries need no script entry.
export function selectLoftdSlotEntryCommand(host: RemoteHostPlatform, directory: string): string {
  assertPosixLoftdHost(host)
  const inSlot = (name: string): string => `"$loftd_slot"/${quotePosixShell(name)}`
  const standalone = inSlot(ORCAD_STANDALONE_POSIX_EXECUTABLE)
  const server = inSlot(LOFTD_SLOT_ENTRY_NAMES.server)
  const legacyServer = inSlot(LEGACY_LOFTD_SLOT_ENTRY_NAMES.server)
  const launcher = inSlot(LOFTD_SLOT_ENTRY_NAMES.launcher)
  return (
    `${assignLoftdSlot(directory)}` +
    `if [ -x ${standalone} ]; then loftd_entry=; ` +
    `elif [ -f ${server} ]; then loftd_entry=${server}; ` +
    `elif [ -f ${legacyServer} ]; then loftd_entry=${legacyServer}; ` +
    `elif [ -f ${launcher} ]; then loftd_entry=${launcher}; ` +
    `else loftd_entry="$loftd_slot"/${quotePosixShell(LEGACY_LOFTD_SLOT_ENTRY_NAMES.launcher)}; fi`
  )
}

/** Set $loftd_runtime or exit 78; callers decide what an absent marker means. */
export function loftdNodeSlotRuntimeCommand(host: RemoteHostPlatform, directory: string): string {
  assertPosixLoftdHost(host)
  const nodeMarker = `"$loftd_slot"/${quotePosixShell(ORCAD_NODE_RUNTIME_MARKER_FILENAME)}`
  const nodeRuntimePrefix = `"\${loftd_slot%/*}"/${quotePosixShell(
    `${ORCAD_RUNTIMES_DIRNAME}/${ORCAD_NODE_RUNTIME_DIR_PREFIX}`
  )}`
  const nodeExecutable = quotePosixShell(`/${ORCAD_NODE_RUNTIME_POSIX_EXECUTABLE}`)
  return (
    `${assignLoftdSlot(directory)}loftd_node_sha=$(cat ${nodeMarker}) || exit 78; ` +
    // The digest becomes a path segment; reject non-SHA256 values.
    // Leading ( keeps the case pattern parseable inside command substitution.
    'case "$loftd_node_sha" in ("" | *[!0-9a-f]*) exit 78;; esac; ' +
    '[ "${#loftd_node_sha}" -eq 64 ] || exit 78; ' +
    `loftd_runtime=${nodeRuntimePrefix}"$loftd_node_sha"${nodeExecutable}; ` +
    '[ -x "$loftd_runtime" ] || exit 78; '
  )
}

/** Keeps address space small under RLIMIT_AS: undici's WASM memory otherwise reserves 4-9 GiB (#37538).
 * Caps any WASM memory in orcad at 64 MiB. Pinned Node only: older host Node rejects the flag. */
const LOFTD_PINNED_NODE_FLAGS = '--disable-wasm-trap-handler --wasm-max-mem-pages=1024'

/** Also sets $loftd_runtime_flags. Legacy host Node fallback must never hide an incomplete Node or Bun slot. */
export function selectLoftdSlotRuntimeCommand(
  host: RemoteHostPlatform,
  directory: string,
  legacyNodePath: string
): string {
  assertPosixLoftdHost(host)
  const standalone = quotePosixShell(
    joinRemotePath(host, directory, ORCAD_STANDALONE_POSIX_EXECUTABLE)
  )
  const nodeMarker = quotePosixShell(
    joinRemotePath(host, directory, ORCAD_NODE_RUNTIME_MARKER_FILENAME)
  )
  const runtime = quotePosixShell(joinRemotePath(host, directory, loftdBunRuntimeFilename(host.os)))
  const target = quotePosixShell(joinRemotePath(host, directory, LOFTD_BUILD_TARGET_FILENAME))
  return (
    // One compound command: launch chains it with && after cd.
    `if [ -x ${standalone} ]; then loftd_runtime=${standalone}; loftd_runtime_flags=; ` +
    `elif [ -e ${nodeMarker} ]; then ${loftdNodeSlotRuntimeCommand(host, directory)}` +
    `loftd_runtime_flags=${quotePosixShell(LOFTD_PINNED_NODE_FLAGS)}; ` +
    `elif [ -e ${target} ] || [ -e ${runtime} ]; then ` +
    `[ -x ${runtime} ] || exit 78; loftd_runtime=${runtime}; loftd_runtime_flags=; ` +
    `else loftd_runtime=${quotePosixShell(legacyNodePath)}; loftd_runtime_flags=; fi`
  )
}
