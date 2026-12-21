import { lstat, readFile } from 'node:fs/promises'
import {
  parseRawManagedPolicy,
  type LoftManagedPolicyLoadState
} from '../../../shared/loft-profiles/loft-managed-policy'
import { parseJsonWithoutByteOrderMark } from '../../../shared/text/byte-order-mark'
import { LINUX_MANAGED_POLICY_PATH } from './managed-policy-paths'

function isMissingFileError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error.code === 'ENOENT' || error.code === 'ENOTDIR')
  )
}

export async function readLinuxManagedPolicyFromPath(
  policyPath: string = LINUX_MANAGED_POLICY_PATH,
  options: { requireRootOwner?: boolean } = {}
): Promise<LoftManagedPolicyLoadState> {
  const requireRootOwner = options.requireRootOwner ?? true
  let stats
  try {
    stats = await lstat(policyPath)
  } catch (error) {
    if (isMissingFileError(error)) {
      return { status: 'none' }
    }
    return {
      status: 'invalid',
      source: 'linux-etc',
      error: 'Managed policy file could not be inspected.'
    }
  }
  if (!stats.isFile() || stats.isSymbolicLink()) {
    return {
      status: 'invalid',
      source: 'linux-etc',
      error: 'Managed policy path must be a regular file, not a symlink.'
    }
  }
  if (requireRootOwner && stats.uid !== 0) {
    return {
      status: 'invalid',
      source: 'linux-etc',
      error: 'Managed policy file must be owned by root.'
    }
  }
  if ((stats.mode & 0o022) !== 0) {
    return {
      status: 'invalid',
      source: 'linux-etc',
      error: 'Managed policy file must not be group- or world-writable.'
    }
  }
  try {
    const contents = await readFile(policyPath, 'utf-8')
    return parseRawManagedPolicy(parseJsonWithoutByteOrderMark(contents), 'linux-etc')
  } catch {
    return {
      status: 'invalid',
      source: 'linux-etc',
      error: 'Managed policy file is not valid JSON.'
    }
  }
}
