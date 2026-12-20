import { createHash, randomUUID } from 'node:crypto'
import { rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { FOLDER_WORKSPACE_INSTANCE_SEPARATOR } from '../../shared/worktree/id'
import { windowsFsPath } from '../wsl/filesystem/wsl-unc-drive-fs-path'
import { LEGACY_DOT_DIR } from '../../shared/legacy/orca-persisted-names'
import { LOFT_DOT_DIR } from '../../shared/loft-persisted-names'

const FOLDER_RUNNER_DIR = LOFT_DOT_DIR

// One directory per workspace, so removal deletes it without listing its siblings' runners.
function runnerDirName(worktreeId: string): string {
  if (worktreeId.startsWith('folder:')) {
    return `setup-runner-group-${createHash('sha256').update(worktreeId).digest('hex')}`
  }
  const separatorIdx = worktreeId.lastIndexOf(FOLDER_WORKSPACE_INSTANCE_SEPARATOR)
  const instance =
    separatorIdx === -1
      ? 'root'
      : worktreeId.slice(separatorIdx + FOLDER_WORKSPACE_INSTANCE_SEPARATOR.length)
  return `setup-runner-${instance.replace(/[^A-Za-z0-9-]/g, '_')}`
}

/** A fresh file per launch: workspaces share the folder, and bash/cmd re-read a runner by offset while it runs. */
export function newFolderSetupRunnerPath(
  folderPath: string,
  worktreeId: string,
  extension: 'sh' | 'cmd'
): string {
  return join(
    folderPath,
    FOLDER_RUNNER_DIR,
    runnerDirName(worktreeId),
    `${randomUUID()}.${extension}`
  )
}

/** A folder may itself be a Git checkout; keep its runners out of `git status` without editing its files. */
export async function ignoreFolderSetupRunners(loftDirFsPath: string): Promise<void> {
  await writeFile(join(loftDirFsPath, '.gitignore'), 'setup-runner-*\n.gitignore\n', {
    flag: 'wx'
  }).catch(() => undefined)
}

/** Call after the workspace's processes stopped, so no running script loses its file. */
export async function removeFolderSetupRunnerFiles(
  folderPath: string,
  worktreeId: string
): Promise<void> {
  // legacy-read: runners Agent Loft <=1.7.x left in `.orca`.
  for (const runnerDir of [FOLDER_RUNNER_DIR, LEGACY_DOT_DIR]) {
    const dir = windowsFsPath(join(folderPath, runnerDir, runnerDirName(worktreeId)))
    await rm(dir, { recursive: true, force: true }).catch((error: unknown) => {
      console.warn(`[hooks] could not remove setup runners in ${dir}:`, error)
    })
  }
}
