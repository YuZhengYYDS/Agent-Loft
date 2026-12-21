// Daemons outlive instance locks; pin their entry/runtime slots separately.
import { readdirSync, readFileSync } from 'node:fs'
import { isAbsolute, join, relative, resolve, sep } from 'node:path'
import { parseDaemonPidFile } from '../../daemon/endpoint/identity/daemon-pid-file-parse'
import {
  hasErrorCode,
  isProcessAlive
} from '../../daemon/endpoint/identity/daemon-process-inspection'
import {
  currentLoftdPeerMachine,
  loftdPeerPidIsJudgeableHere,
  type LoftdPeerMachine
} from '../instance-lock/loftd-lock-holder-locality'
import { loftdDataRootIsOnLocalDisk } from '../instance-lock/loftd-data-root-locality'

export type LoftdSlotPeerJudge = {
  self: LoftdPeerMachine
  dataRootIsOnLocalDisk: (dataRoot: string) => boolean
}

export function defaultLoftdSlotPeerJudge(): LoftdSlotPeerJudge {
  return { self: currentLoftdPeerMachine(), dataRootIsOnLocalDisk: loftdDataRootIsOnLocalDisk }
}

const DAEMON_PID_FILE = /^daemon-v\d+\.pid$/u

/** Null when live-daemon slot ownership cannot be established. */
export function liveDaemonLoftdSlots(
  userDataPath: string,
  cacheRoots: string | readonly string[],
  isAlive: (pid: number) => boolean = isProcessAlive,
  judge: LoftdSlotPeerJudge = defaultLoftdSlotPeerJudge()
): string[] | null {
  const slots: string[] = []
  // A relay's daemon records sit one folder down, as in the legacy-holder scan.
  const runtimeDirs = [join(userDataPath, 'daemon'), join(userDataPath, 'daemon', 'relay')]
  const candidates: { dir: string; name: string }[] = []
  for (const dir of runtimeDirs) {
    try {
      candidates.push(
        ...readdirSync(dir)
          .filter((name) => DAEMON_PID_FILE.test(name))
          .map((name) => ({ dir, name }))
      )
    } catch (error) {
      // Only ENOENT proves absence; other errors leave slot ownership unknown.
      if (!hasErrorCode(error, 'ENOENT')) {
        return null
      }
    }
  }
  for (const { dir, name } of candidates) {
    let record
    try {
      record = parseDaemonPidFile(readFileSync(join(dir, name), 'utf8'))
    } catch {
      return null
    }
    if (!record || !Number.isInteger(record.pid) || record.pid <= 0) {
      // Torn/incomplete records cannot prove that their process is gone.
      return null
    }
    // Shared-home records from another machine/boot remain unverifiable; keep their slots.
    const judgeable = loftdPeerPidIsJudgeableHere(
      { bootId: record.bootId ?? undefined },
      judge.self,
      () => judge.dataRootIsOnLocalDisk(userDataPath)
    )
    if (judgeable && !isAlive(record.pid)) {
      continue
    }
    for (const path of [record.entryPath, record.spawnerExecPath]) {
      const slot = path ? slotContainingAny([cacheRoots].flat(), path) : null
      if (slot) {
        slots.push(slot)
      }
    }
  }
  return slots
}

function slotContainingAny(cacheRoots: readonly string[], path: string): string | null {
  for (const cacheRoot of cacheRoots) {
    const slot = slotContaining(cacheRoot, path)
    if (slot) {
      return slot
    }
  }
  return null
}

function slotContaining(cacheRoot: string, path: string): string | null {
  const rel = relative(resolve(cacheRoot), resolve(path))
  const [target, slot] = rel.split(sep)
  return rel && !isAbsolute(rel) && target !== '..' && target && slot ? slot : null
}
