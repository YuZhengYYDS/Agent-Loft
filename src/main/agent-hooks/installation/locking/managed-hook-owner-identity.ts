import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { link, lstat, mkdir, readFile, readlink, rename, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'
import {
  windowsPowerShellPath,
  windowsSystem32Binary
} from '@agent-loft/process-host/windows-system-binary'
import { LOFT_MANAGED_HOOKS_TMP_PREFIX } from '../../../../shared/loft-persisted-names'
import { LEGACY_MANAGED_HOOKS_TMP_PREFIX } from '../../../../shared/legacy/orca-persisted-names'

const runtimeHostIdentity = `runtime:${randomUUID()}`
const runtimeProcessIdentity = `runtime:${randomUUID()}`
let hostIdentityPromise: Promise<string> | undefined
let bootIdentityPromise: Promise<string | undefined> | undefined
let selfProcessIdentityPromise: Promise<string | null | undefined> | undefined
const HOST_TOKEN_PATTERN = /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i
const WINDOWS_PROCESS_IDENTITY_TIMEOUT_MS = 5_000

function getWindowsPowerShellPath(): string {
  return windowsPowerShellPath()
}

function getWindowsRegistryPath(): string {
  return windowsSystem32Binary('reg.exe')
}

function hasCode(error: unknown, code: string): boolean {
  return error instanceof Error && 'code' in error && error.code === code
}

export function parseLinuxStartTicks(statLine: string): string | null {
  const commandEnd = statLine.lastIndexOf(')')
  if (commandEnd === -1) {
    return null
  }
  // Field 22 is index 19 after removing pid and the parenthesized command.
  const startTicks = statLine
    .slice(commandEnd + 1)
    .trim()
    .split(/\s+/)[19]
  return startTicks ?? null
}

async function readLinuxPidNamespace(pid: number): Promise<string | undefined> {
  try {
    const namespace = await readlink(`/proc/${pid}/ns/pid`)
    return namespace.trim() || undefined
  } catch {
    return undefined
  }
}

async function readPublishedHostToken(path: string, uid: number): Promise<string | undefined> {
  try {
    const stats = await lstat(path)
    if (!stats.isFile() || stats.uid !== uid || (stats.mode & 0o077) !== 0) {
      return undefined
    }
    const token = (await readFile(path, 'utf8')).trim()
    return HOST_TOKEN_PATTERN.test(token) ? token : undefined
  } catch {
    return undefined
  }
}

async function isPrivateOwnedDirectory(directory: string, uid: number): Promise<boolean> {
  const stats = await lstat(directory)
  return stats.isDirectory() && stats.uid === uid && (stats.mode & 0o077) === 0
}

// Publish a complete token atomically across relay processes; the first writer wins.
async function publishHostToken(directory: string, token: string): Promise<void> {
  const draftPath = join(directory, `host-id-draft-${randomUUID()}`)
  await writeFile(draftPath, token, { encoding: 'utf8', flag: 'wx', mode: 0o600 })
  try {
    await link(draftPath, join(directory, 'host-id')).catch((error) => {
      if (!hasCode(error, 'EEXIST')) {
        throw error
      }
    })
  } finally {
    await unlink(draftPath).catch(() => {})
  }
}

// Remove in 1.9.0: a 1.7.x process on this host reads only the old folder, so it must name the same host.
async function mirrorHostTokenForLegacy(root: string, uid: number, token: string): Promise<void> {
  const legacyDirectory = join(root, `${LEGACY_MANAGED_HOOKS_TMP_PREFIX}${uid}`)
  try {
    await mkdir(legacyDirectory, { recursive: true, mode: 0o700 })
    if (await isPrivateOwnedDirectory(legacyDirectory, uid)) {
      await publishHostToken(legacyDirectory, token)
    }
  } catch {}
}

async function replaceHostToken(directory: string, token: string): Promise<void> {
  const draftPath = join(directory, `host-id-draft-${randomUUID()}`)
  await writeFile(draftPath, token, { encoding: 'utf8', flag: 'wx', mode: 0o600 })
  try {
    await rename(draftPath, join(directory, 'host-id'))
  } catch (error) {
    await unlink(draftPath).catch(() => {})
    throw error
  }
}

export async function readDurableHostToken(root = '/var/tmp'): Promise<string | undefined> {
  const uid = process.getuid?.()
  if ((process.platform !== 'linux' && process.platform !== 'darwin') || uid === undefined) {
    return undefined
  }
  const directory = join(root, `${LOFT_MANAGED_HOOKS_TMP_PREFIX}${uid}`)
  const tokenPath = join(directory, 'host-id')
  try {
    await mkdir(directory, { recursive: true, mode: 0o700 })
    if (!(await isPrivateOwnedDirectory(directory, uid))) {
      return undefined
    }
    const legacyPath = join(root, `${LEGACY_MANAGED_HOOKS_TMP_PREFIX}${uid}`, 'host-id')
    let token = await readPublishedHostToken(tokenPath, uid)
    if (!token) {
      // Adopt a 1.7.x token so a lock either build holds names one host.
      await publishHostToken(
        directory,
        (await readPublishedHostToken(legacyPath, uid)) ?? randomUUID()
      )
      token = await readPublishedHostToken(tokenPath, uid)
    }
    if (token) {
      const legacy = await readPublishedHostToken(legacyPath, uid)
      if (legacy === undefined) {
        await mirrorHostTokenForLegacy(root, uid, token)
      } else if (legacy !== token) {
        // A running 1.7.x process holds the old token, so the old one names the host.
        await replaceHostToken(directory, legacy)
        token = await readPublishedHostToken(tokenPath, uid)
      }
    }
    return token
  } catch {
    return undefined
  }
}

async function readHostIdentity(): Promise<string> {
  const durableToken = await readDurableHostToken()
  if (durableToken) {
    return `host-token:${durableToken}`
  }
  if (process.platform === 'linux') {
    // A process-local identity can release its own lock but prevents later processes stealing its residue.
    return runtimeHostIdentity
  }
  if (process.platform === 'win32') {
    try {
      const { stdout } = await promisify(execFile)(
        getWindowsRegistryPath(),
        ['query', 'HKLM\\SOFTWARE\\Microsoft\\Cryptography', '/v', 'MachineGuid'],
        { encoding: 'utf8', timeout: 1_000, windowsHide: true }
      )
      const machineGuid = /^\s*MachineGuid\s+REG_\w+\s+(.+?)\s*$/im.exec(stdout)?.[1]
      return machineGuid ? `win32:${machineGuid.toLowerCase()}` : runtimeHostIdentity
    } catch {
      return runtimeHostIdentity
    }
  }
  if (process.platform === 'darwin') {
    try {
      const { stdout } = await promisify(execFile)(
        'ioreg',
        ['-rd1', '-c', 'IOPlatformExpertDevice'],
        {
          encoding: 'utf8',
          timeout: 1_000
        }
      )
      const platformId = /"IOPlatformUUID"\s*=\s*"([^"]+)"/.exec(stdout)?.[1]
      return platformId ? `darwin:${platformId}` : runtimeHostIdentity
    } catch {
      return runtimeHostIdentity
    }
  }
  return runtimeHostIdentity
}

export async function readBootIdentity(): Promise<string | undefined> {
  if (process.platform === 'linux') {
    try {
      const bootId = (await readFile('/proc/sys/kernel/random/boot_id', 'utf8')).trim()
      return bootId || undefined
    } catch {
      return undefined
    }
  }

  if (process.platform === 'darwin') {
    try {
      const { stdout } = await promisify(execFile)('sysctl', ['-n', 'kern.bootsessionuuid'], {
        encoding: 'utf8',
        timeout: 1_000
      })
      const bootSessionId = stdout.trim()
      return bootSessionId || undefined
    } catch {
      return undefined
    }
  }

  return undefined
}

export async function readManagedHookHostIdentity(): Promise<string> {
  hostIdentityPromise ??= readHostIdentity()
  return await hostIdentityPromise
}

/** Bind a stable SSH identity to one execution runtime before comparing its PIDs. */
export function scopeManagedHookHostIdentity(
  executionIdentity: string,
  hostKeyFingerprint?: string
): string {
  return hostKeyFingerprint
    ? `ssh-host-key:${hostKeyFingerprint}:execution:${executionIdentity}`
    : executionIdentity
}

/** null means confirmed missing; undefined means the platform probe was unavailable. */
export async function readManagedHookProcessIdentity(
  pid: number
): Promise<string | null | undefined> {
  if (process.platform === 'win32' && pid === process.pid) {
    selfProcessIdentityPromise ??= readProcessIdentity(pid)
    return await selfProcessIdentityPromise
  }
  return await readProcessIdentity(pid)
}

async function readProcessIdentity(pid: number): Promise<string | null | undefined> {
  if (process.platform === 'linux') {
    try {
      const [statLine, pidNamespace, bootIdentity] = await Promise.all([
        readFile(`/proc/${pid}/stat`, 'utf8'),
        readLinuxPidNamespace(pid),
        (bootIdentityPromise ??= readBootIdentity())
      ])
      const startTicks = parseLinuxStartTicks(statLine)
      return startTicks
        ? `linux:${pidNamespace ?? 'unknown-namespace'}:${bootIdentity ?? 'unknown-boot'}:${startTicks}`
        : undefined
    } catch (error) {
      if (hasCode(error, 'ENOENT')) {
        return null
      }
      return pid === process.pid ? runtimeProcessIdentity : undefined
    }
  }

  if (process.platform === 'win32') {
    try {
      const { stdout } = await promisify(execFile)(
        getWindowsPowerShellPath(),
        [
          '-NoProfile',
          '-NonInteractive',
          '-Command',
          `$ErrorActionPreference = 'Stop'; ` +
            `$p = Get-CimInstance Win32_Process -Filter "ProcessId = ${pid}"; ` +
            `if (!$p) { 'missing'; exit 0 }; ` +
            `[string]([DateTimeOffset]$p.CreationDate).ToUnixTimeMilliseconds()`
        ],
        { encoding: 'utf8', timeout: WINDOWS_PROCESS_IDENTITY_TIMEOUT_MS, windowsHide: true }
      )
      const startedAt = stdout.trim()
      return startedAt === 'missing' ? null : startedAt ? `win32:${pid}:${startedAt}` : undefined
    } catch {
      try {
        process.kill(pid, 0)
        return pid === process.pid ? runtimeProcessIdentity : undefined
      } catch (error) {
        return hasCode(error, 'ESRCH') ? null : undefined
      }
    }
  }

  bootIdentityPromise ??= readBootIdentity()
  const bootIdentity = await bootIdentityPromise
  try {
    const { stdout } = await promisify(execFile)(
      'ps',
      ['-o', 'lstart=', '-o', 'command=', '-p', String(pid)],
      {
        encoding: 'utf8',
        timeout: 1_000,
        // Fix locale so relay processes compare stable lstart identities.
        env: { ...process.env, LC_ALL: 'C', LANG: 'C' }
      }
    )
    const startedAt = stdout.trim()
    return startedAt ? `${process.platform}:${bootIdentity ?? 'unknown-boot'}:${startedAt}` : null
  } catch {
    try {
      process.kill(pid, 0)
      return undefined
    } catch (error) {
      if (hasCode(error, 'ESRCH')) {
        return null
      }
      return pid === process.pid ? runtimeProcessIdentity : undefined
    }
  }
}
