import {
  LEGACY_LINUX_MANAGED_POLICY_PATH,
  LEGACY_WINDOWS_MANAGED_POLICY_REG_KEY
} from '../../../shared/legacy/orca-persisted-names'
import { lstat, readFile } from 'node:fs/promises'
import { readLinuxManagedPolicyFromPath } from './managed-policy-linux-reader'
import { userInfo } from 'node:os'
import { runProcess } from '@agent-loft/process-host'
import {
  parseRawManagedPolicy,
  type LoftManagedPolicyLoadState
} from '../../../shared/loft-profiles/loft-managed-policy'
import { getAppEnvironment, hasAppEnvironment } from '../../../shared/app-lifecycle/app-environment'
import {
  getMacOsManagedPreferencesPaths,
  hasWindowsSubkey,
  parseWindowsRegQueryOutput,
  WINDOWS_MANAGED_POLICY_REG_KEY,
  windowsNativeRegistryValuesToPolicyRecord
} from './managed-policy-paths'
import {
  loadWindowsNativeRegistry,
  type WindowsNativeRegistryValue
} from '../../windows/windows-native-registry'

const OS_TOOL_TIMEOUT_MS = 4_000

function isPackagedBuild(): boolean {
  return hasAppEnvironment() && getAppEnvironment().isPackaged()
}

async function readDevOverrideManagedPolicy(
  env: NodeJS.ProcessEnv,
  packaged: boolean
): Promise<LoftManagedPolicyLoadState | null> {
  if (packaged || env.NODE_ENV === 'production') {
    return null
  }
  const inline = env.AGENT_LOFT_MANAGED_POLICY_JSON?.trim()
  if (inline) {
    try {
      return parseRawManagedPolicy(JSON.parse(inline), 'dev-override')
    } catch {
      return {
        status: 'invalid',
        source: 'dev-override',
        error: 'AGENT_LOFT_MANAGED_POLICY_JSON is not valid JSON.'
      }
    }
  }
  const filePath = env.AGENT_LOFT_MANAGED_POLICY_FILE?.trim()
  if (filePath) {
    try {
      const contents = await readFile(filePath, 'utf-8')
      return parseRawManagedPolicy(JSON.parse(contents), 'dev-override')
    } catch (error) {
      return {
        status: 'invalid',
        source: 'dev-override',
        error: `Could not read AGENT_LOFT_MANAGED_POLICY_FILE: ${error instanceof Error ? error.message : String(error)}`
      }
    }
  }
  return null
}

function isMissingFileError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error.code === 'ENOENT' || error.code === 'ENOTDIR')
  )
}

async function readMacOsManagedPolicy(
  paths: readonly string[] = getMacOsManagedPreferencesPaths(safeUsername())
): Promise<LoftManagedPolicyLoadState> {
  for (const plistPath of paths) {
    let stats
    try {
      stats = await lstat(plistPath)
    } catch (error) {
      if (isMissingFileError(error)) {
        continue
      }
      return {
        status: 'invalid',
        source: 'macos-mdm',
        error: 'Managed preferences file could not be inspected.'
      }
    }
    if (
      !stats.isFile() ||
      stats.isSymbolicLink() ||
      stats.uid !== 0 ||
      (stats.mode & 0o022) !== 0
    ) {
      return {
        status: 'invalid',
        source: 'macos-mdm',
        error: 'Managed preferences file must be a root-owned, non-writable regular file.'
      }
    }
    try {
      const result = await runProcess({
        program: '/usr/bin/plutil',
        args: ['-convert', 'json', '-o', '-', plistPath],
        timeoutMs: OS_TOOL_TIMEOUT_MS
      })
      if (result.code !== 0 || result.timedOut || result.outputTruncated) {
        return {
          status: 'invalid',
          source: 'macos-mdm',
          error: 'Could not parse macOS Managed Preferences plist.'
        }
      }
      return parseRawManagedPolicy(JSON.parse(result.stdout), 'macos-mdm')
    } catch {
      return {
        status: 'invalid',
        source: 'macos-mdm',
        error: 'Could not read macOS Managed Preferences plist.'
      }
    }
  }
  return { status: 'none' }
}

function trustedWindowsRegExePath(): string {
  const sysRoot = process.env.SystemRoot?.trim()
  if (sysRoot && /^[A-Za-z]:\\Windows$/i.test(sysRoot)) {
    return `${sysRoot}\\System32\\reg.exe`
  }
  return 'C:\\Windows\\System32\\reg.exe'
}

export type WindowsRegQueryResult = {
  code: number | null
  stdout: string
  timedOut: boolean
  outputTruncated?: boolean
}

export type WindowsNativeRegKeyReader = (
  path: string
) => Record<string, WindowsNativeRegistryValue | undefined> | null | undefined

function invalidWindowsPolicy(error: string): LoftManagedPolicyLoadState {
  return { status: 'invalid', source: 'windows-registry', error }
}

/**
 * In-process Win32 read used when reg.exe itself cannot answer (AppLocker/WDAC block,
 * DisableRegistryTools, slow spawn). It cannot be blocked per-executable or time out, so an
 * unmanaged host is not locked out by a reg.exe failure, while a present policy key is still
 * read and enforced.
 */
function readWindowsManagedPolicyFromNativeRegistry(
  regKey: string,
  readNativeKey: WindowsNativeRegKeyReader
): LoftManagedPolicyLoadState {
  let values: ReturnType<WindowsNativeRegKeyReader>
  try {
    values = readNativeKey(regKey.replace(/^HKLM\\/i, ''))
  } catch {
    return invalidWindowsPolicy(
      'Failed to read Windows managed policy registry key with reg.exe and the native registry API.'
    )
  }
  if (values === null || values === undefined) {
    // Key absent. Denied, errored, or malformed reads throw in the addon and fail closed above.
    return { status: 'none' }
  }
  const parsed = windowsNativeRegistryValuesToPolicyRecord(values)
  if (Object.keys(parsed).length === 0) {
    return invalidWindowsPolicy(
      'Windows Agent Loft managed policy key is present but contains no policy values.'
    )
  }
  return parseRawManagedPolicy(parsed, 'windows-registry')
}

export async function readWindowsManagedPolicy(
  regKey: string = WINDOWS_MANAGED_POLICY_REG_KEY,
  queryKey: (key: string) => Promise<WindowsRegQueryResult> = async (key) => {
    const result = await runProcess({
      program: trustedWindowsRegExePath(),
      args: ['query', key],
      timeoutMs: OS_TOOL_TIMEOUT_MS
    })
    return {
      code: result.code,
      stdout: result.stdout,
      timedOut: result.timedOut,
      outputTruncated: result.outputTruncated === true
    }
  },
  readNativeKey: WindowsNativeRegKeyReader = (path) => {
    const registry = loadWindowsNativeRegistry()
    return registry.getRegistryKey(registry.HK.LM, path)
  }
): Promise<LoftManagedPolicyLoadState> {
  try {
    const result = await queryKey(regKey)
    if (!result.timedOut && !result.outputTruncated && result.code === 0) {
      const parsed = parseWindowsRegQueryOutput(result.stdout)
      if (Object.keys(parsed).length === 0) {
        return invalidWindowsPolicy(
          'Windows Agent Loft managed policy key is present but contains no policy values.'
        )
      }
      return parseRawManagedPolicy(parsed, 'windows-registry')
    }
    if (!result.timedOut && !result.outputTruncated) {
      // Locale-independent absence check: walk the key path under HKLM\SOFTWARE\Policies and report
      // none only when a segment is missing (restricted ACL on an existing key fails closed).
      const segments = regKey.split('\\')
      for (let depth = 3; depth < segments.length; depth++) {
        const parentKey = segments.slice(0, depth).join('\\')
        const parent = await queryKey(parentKey)
        if (parent.code !== 0 || parent.timedOut || parent.outputTruncated) {
          if (depth === 3 || parent.outputTruncated) {
            break
          }
          return invalidWindowsPolicy('Windows managed policy key exists but could not be read.')
        }
        if (!hasWindowsSubkey(parent.stdout, segments[depth]!, parentKey)) {
          return { status: 'none' }
        }
        if (depth === segments.length - 1) {
          return invalidWindowsPolicy('Windows managed policy key exists but could not be read.')
        }
      }
      // The Policies root failed or output was truncated: fall back to the native registry API.
    }
  } catch {
    // reg.exe could not be spawned at all.
  }
  return readWindowsManagedPolicyFromNativeRegistry(regKey, readNativeKey)
}

export { readLinuxManagedPolicyFromPath }

function safeUsername(): string | undefined {
  try {
    return userInfo().username
  } catch {
    return undefined
  }
}

/** Policy from the first location that has one; an unreadable one fails closed instead of falling through. */
export async function firstManagedPolicyFound(
  readers: readonly (() => Promise<LoftManagedPolicyLoadState>)[]
): Promise<LoftManagedPolicyLoadState> {
  for (const read of readers) {
    const state = await read()
    if (state.status !== 'none') {
      return state
    }
  }
  return { status: 'none' }
}

export async function loadManagedPolicy(options?: {
  platform?: NodeJS.Platform
  env?: NodeJS.ProcessEnv
  packaged?: boolean
}): Promise<LoftManagedPolicyLoadState> {
  const env = options?.env ?? process.env
  const packaged = options?.packaged ?? isPackagedBuild()
  const devOverride = await readDevOverrideManagedPolicy(env, packaged)
  if (devOverride) {
    return devOverride
  }
  const platform = options?.platform ?? process.platform
  if (platform === 'darwin') {
    return readMacOsManagedPolicy()
  }
  if (platform === 'win32') {
    return firstManagedPolicyFound([
      () => readWindowsManagedPolicy(),
      () => readWindowsManagedPolicy(LEGACY_WINDOWS_MANAGED_POLICY_REG_KEY)
    ])
  }
  if (platform === 'linux') {
    return firstManagedPolicyFound([
      () => readLinuxManagedPolicyFromPath(),
      () => readLinuxManagedPolicyFromPath(LEGACY_LINUX_MANAGED_POLICY_PATH)
    ])
  }
  return { status: 'none' }
}
