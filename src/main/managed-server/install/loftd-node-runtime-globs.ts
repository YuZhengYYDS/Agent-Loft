import {
  ORCAD_NODE_RUNTIME_DIR_PREFIX,
  ORCAD_NODE_RUNTIME_POSIX_EXECUTABLE,
  ORCAD_RUNTIMES_DIRNAME
} from '../../../shared/remote-runtime/loftd-distribution/loftd-artifacts'
import { ORCAD_STANDALONE_POSIX_EXECUTABLE } from '../../../shared/remote-runtime/loftd-distribution/loftd-standalone-executable'
import { quotePosixShell } from '../../../shared/shell/launch/shell-argument-quoting'
import { LEGACY_LOFTD_REMOTE_DIR, LOFTD_REMOTE_DIR } from './remote-install-root'
import { ORCAD_MACHINE_HOMES_DIRNAME } from '../host-state/loftd-machine-home'

// A 1.7.x install still serves until the first 1.8.0 activation commits, so both roots are searched.
const INSTALL_ROOTS = [LOFTD_REMOTE_DIR, LEGACY_LOFTD_REMOTE_DIR] as const

function globWords(entry: (root: string) => [string, string]): [string, string] {
  const words = INSTALL_ROOTS.map(entry)
  return [words.map(([own]) => own).join(' '), words.map(([, machine]) => machine).join(' ')]
}

/** POSIX shell glob words for orcad's pinned Node runtimes; machine homes may hold other architectures, so callers must self-test each match. */
export function loftdPosixNodeRuntimeGlobs(): [string, string] {
  const executable = `/${ORCAD_NODE_RUNTIME_POSIX_EXECUTABLE}`
  return globWords((root) => {
    const store = `${root}/${ORCAD_RUNTIMES_DIRNAME}/${ORCAD_NODE_RUNTIME_DIR_PREFIX}`
    const machineStores = `${root}/${ORCAD_MACHINE_HOMES_DIRNAME}/`
    return [
      `"$HOME"/${quotePosixShell(store)}*${quotePosixShell(executable)}`,
      `"$HOME"/${quotePosixShell(machineStores)}*/${quotePosixShell(store)}*${quotePosixShell(executable)}`
    ]
  })
}

/** POSIX shell glob words for installed standalone Bun `orcad` slots (used by stdio bridge when no Node store is present). */
export function loftdPosixStandaloneBinaryGlobs(): [string, string] {
  const executable = `/${ORCAD_STANDALONE_POSIX_EXECUTABLE}`
  return globWords((root) => {
    const base = `${root}/`
    const machineStores = `${root}/${ORCAD_MACHINE_HOMES_DIRNAME}/`
    return [
      `"$HOME"/${quotePosixShell(base)}*${quotePosixShell(executable)}`,
      `"$HOME"/${quotePosixShell(machineStores)}*/${quotePosixShell(base)}*${quotePosixShell(executable)}`
    ]
  })
}
