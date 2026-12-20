import {
  constants,
  closeSync,
  fstatSync,
  lstatSync,
  mkdirSync,
  openSync,
  statfsSync
} from 'node:fs'
import { filesystemTypeIsLocalDisk } from '../loftd/instance-lock/loftd-data-root-locality'
import type { DarwinPortScanOperation } from './port-scan-command-protocol'

// 1.7.x apps lock only the first name (frozen as LEGACY_PORT_SCAN_LOCK_DIR_PREFIX), so it is taken
// first, which also keeps the lock order. Inline so this worker's closure skips the frozen file.
const LOCK_DIR_PREFIXES = ['orca-port-scan-', 'agent-loft-port-scan-'] as const

/** The child inherits these open-file descriptions; closing a duplicate never unlocks one. */
export function openDarwinPortScanLock(operation: DarwinPortScanOperation): number[] | null {
  const fds: number[] = []
  try {
    for (const prefix of LOCK_DIR_PREFIXES) {
      const fd = openDarwinPortScanLockAt(prefix, operation)
      if (fd === null) {
        fds.forEach((held) => closeSync(held))
        return null
      }
      fds.push(fd)
    }
    return fds
  } catch (error) {
    fds.forEach((fd) => closeSync(fd))
    throw error
  }
}

function openDarwinPortScanLockAt(
  prefix: string,
  operation: DarwinPortScanOperation
): number | null {
  const uid = process.getuid?.()
  const root = '/private/var/tmp'
  const parent = lstatSync(root)
  const filesystem = statfsSync(root)
  if (
    uid === undefined ||
    !parent.isDirectory() ||
    parent.uid !== 0 ||
    (parent.mode & 0o1000) === 0
  ) {
    throw new Error('Port scan lock storage is unavailable.')
  }
  if (!filesystemTypeIsLocalDisk('darwin', filesystem.type, () => statfsSync('/').type)) {
    return null
  }
  const directory = `${root}/${prefix}${uid}`
  mkdirSync(directory, { mode: 0o700, recursive: true })
  const dir = lstatSync(directory)
  if (
    !dir.isDirectory() ||
    dir.uid !== uid ||
    (dir.mode & 0o7777) !== 0o700 ||
    dir.dev !== parent.dev
  ) {
    throw new Error('Port scan lock directory is unsafe.')
  }
  const path = `${directory}/${operation}`
  // Darwin O_EXLOCK is an ABI constant absent from Node's fs.constants.
  const fd = openSync(
    path,
    constants.O_CREAT | constants.O_RDWR | constants.O_NOFOLLOW | constants.O_NONBLOCK | 0x20,
    0o600
  )
  try {
    const file = fstatSync(fd)
    const entry = lstatSync(path)
    if (
      !file.isFile() ||
      file.uid !== uid ||
      (file.mode & 0o7777) !== 0o600 ||
      file.nlink !== 1 ||
      file.dev !== dir.dev ||
      entry.dev !== file.dev ||
      entry.ino !== file.ino
    ) {
      throw new Error('Port scan lock file is unsafe.')
    }
    return fd
  } catch (error) {
    closeSync(fd)
    throw error
  }
}
