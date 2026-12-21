import { randomUUID } from 'node:crypto'
import { constants } from 'node:fs'
import {
  copyFile,
  link,
  lstat,
  mkdir,
  readFile,
  realpath,
  rename,
  rm,
  writeFile
} from 'node:fs/promises'
import { dirname, join } from 'node:path'
import {
  LEGACY_CONTEXT_BLOCK_NAME,
  LEGACY_CONTEXT_FILE_HEADER_PREFIX
} from '../../../shared/legacy/orca-persisted-names'
import { LOFT_CONTEXT_BLOCK_NAME } from '../../../shared/loft-persisted-names'
import { isHardLinkUnsupported } from '../../filesystem/hard-link-unsupported-error'
import { isDefinitiveAbsence } from '../../../shared/errors/definitive-filesystem-absence'
import { errnoCodeOrUnknown } from '../../../shared/errors/errno-code'
import { realFolderUnderRoot } from '../../filesystem/real-folder-under-root'

const headerEnd = (agentName: string) =>
  `${agentName} chats in this folder; edits are replaced. -->`
// 1.7.x recognizes only the old product name in this line, so it stays written until 1.9.0.
const header = (agentName: string) => `${LEGACY_CONTEXT_FILE_HEADER_PREFIX}${headerEnd(agentName)}`

// A file marked with the new product name (a dev build) is still ours.
const isOwnFile = (existing: string, agentName: string): boolean =>
  existing.startsWith(header(agentName)) ||
  existing.startsWith(`<!-- Agent Loft writes this file for ${headerEnd(agentName)}`)

// A 1.7.x that still runs here fences and strips only the old name, so it stays the one written until 1.9.0.
const BLOCK_START = `<!-- ${LEGACY_CONTEXT_BLOCK_NAME}:begin -->`
const BLOCK_END = `<!-- ${LEGACY_CONTEXT_BLOCK_NAME}:end -->`
const BLOCK_NAMES = `(?:${LOFT_CONTEXT_BLOCK_NAME}|${LEGACY_CONTEXT_BLOCK_NAME})`

/** Agent Loft's own file is replaced whole; a file the user wrote keeps their text and gets Agent Loft's block. */
function withLoftText(existing: string | null, rawText: string, agentName: string): string {
  const text = rawText.replace(new RegExp(`<!--\\s*${BLOCK_NAMES}:(begin|end)\\s*-->`, 'g'), '')
  if (existing === null || isOwnFile(existing, agentName)) {
    return `${header(agentName)}\n\n${text}\n`
  }
  const block = `${BLOCK_START}\n${text}\n${BLOCK_END}`
  const ranges = loftBlockRanges(existing)
  const last = ranges.at(-1)
  if (!last) {
    return `${existing.trimEnd()}\n\n${block}\n`
  }
  // 1.7.x may have appended its own pair beside ours; our pairs and the last one collapse into one block.
  const replaced = existing.slice(0, last.start) + block + existing.slice(last.end)
  return ranges.slice(0, -1).reduceRight((current, range) => cutBlock(current, range), replaced)
}

/** The blocks Agent Loft owns: every loft-named pair, plus the last pair of either name.
 *  Earlier old-name pairs were kept by 1.7.x and may be the user's own text. */
function loftBlockRanges(existing: string): { start: number; end: number }[] {
  // Only markers alone on their lines count, so text that quotes them is left alone; a begin
  // counts only when an end follows it directly, so a stray one cannot swallow the user's text.
  const marks = [
    ...existing.matchAll(new RegExp(`^<!-- ${BLOCK_NAMES}:(begin|end) -->\\r?$`, 'gm'))
  ]
  const pairs: { start: number; end: number; loft: boolean }[] = []
  marks.forEach((mark, i) => {
    const end = marks[i + 1]
    if (mark[1] === 'begin' && end?.[1] === 'end') {
      pairs.push({
        start: mark.index,
        end: end.index + end[0].length,
        loft: mark[0].startsWith(`<!-- ${LOFT_CONTEXT_BLOCK_NAME}:`)
      })
    }
  })
  return pairs
    .filter((pair, i) => pair.loft || i === pairs.length - 1)
    .map(({ start, end }) => ({ start, end }))
}

/** Cuts one block with the line break after it and the one blank line Agent Loft put before it. */
function cutBlock(existing: string, range: { start: number; end: number }): string {
  let start = range.start
  const end = range.end + (/^\r?\n/.exec(existing.slice(range.end))?.[0].length ?? 0)
  const blankBefore = /(?:^|\n)(\r?\n)$/.exec(existing.slice(0, start))
  const blankAfter = /^\r?\n/.exec(existing.slice(end))
  if (blankBefore && (end === existing.length || blankAfter)) {
    start -= blankBefore[1].length
  }
  return existing.slice(0, start) + existing.slice(end)
}

/** Writes Agent Loft's text into `cwd`'s `path` whole, so the agent never reads a half-written file.
 *  A symlink on the way, or a file that cannot be read as UTF-8, stays untouched. The result is readable
 *  only by this host's user, a file the user wrote included, since it now carries the bot's
 *  instructions. An inheritable ACL the user set on the folder still applies on top of that. */
export async function writeFolderContextFile(
  cwd: string,
  path: string,
  agentName: string,
  text: string
): Promise<void> {
  const realCwd = await realpath(cwd).catch(() => cwd)
  const folders = dirname(path)
    .split(/[\\/]/)
    .filter((segment) => segment && segment !== '.')
  // A linked folder on the way would carry the bot's instructions somewhere else.
  if ((await realFolderUnderRoot(cwd, realCwd, folders)) === 'other') {
    return
  }
  const target = join(realCwd, path)
  await replaceWhileUnchanged(
    target,
    async () => {
      const info = await lstat(target).catch(() => null)
      if (!info) {
        await mkdir(dirname(target), { recursive: true })
        return null
      }
      // A link may point outside the folder or into a tracked file, so it is left as the user's.
      return info.isSymbolicLink() ? undefined : readUtf8(target).catch(() => undefined)
    },
    (existing) => withLoftText(existing, text, agentName)
  )
}

/** Takes Agent Loft's text back out of `cwd`'s `path`: deletes a file Agent Loft wrote for `agentName`, or
 *  removes only Agent Loft's block from a file the user wrote. A symlink, or a file that cannot be
 *  read as UTF-8, stays. */
export async function removeFolderContextFile(
  cwd: string,
  path: string,
  agentName: string
): Promise<void> {
  const target = join(await realpath(cwd).catch(() => cwd), path)
  await replaceWhileUnchanged(
    target,
    async () => {
      const info = await lstat(target).catch(() => null)
      return info?.isFile() ? readUtf8(target).catch(() => undefined) : undefined
    },
    (existing) => (existing === null ? undefined : withoutLoftText(existing, agentName))
  )
}

/** Agent Loft's own file goes whole (null). From a file the user wrote only Agent Loft's block goes, with the
 *  line break after it and the one blank line Agent Loft put before it, so the user's bytes stay; with no
 *  block there is nothing to do (undefined). */
function withoutLoftText(existing: string, agentName: string): string | null | undefined {
  if (isOwnFile(existing, agentName)) {
    return null
  }
  const ranges = loftBlockRanges(existing)
  return ranges.length === 0
    ? undefined
    : ranges.reduceRight((current, range) => cutBlock(current, range), existing)
}

const UPDATE_PASSES = 3

/** Puts `next(current)` in place of `target` (null deletes it) only while the file still holds the
 *  text it was made from, so a save landing meanwhile is never replaced; the next pass starts from
 *  that save. `read` returns null for no file and undefined for a file to leave alone; `next`
 *  returns undefined when there is nothing to change. The result is
 *  readable only by this host's user, since it carries the bot's instructions. */
async function replaceWhileUnchanged(
  target: string,
  read: () => Promise<string | null | undefined>,
  next: (current: string | null) => string | null | undefined
): Promise<void> {
  for (let pass = 0; pass < UPDATE_PASSES; pass++) {
    const current = await read()
    if (current === undefined) {
      return
    }
    // Rewritten even when equal, so a file made readable by others again goes back to 0600.
    const content = next(current)
    if (content === undefined) {
      return
    }
    if (await publishIfUnchanged(target, current, content)) {
      return
    }
  }
}

/** False, changing nothing, when `target` no longer holds `expected`. The file never goes missing
 *  meanwhile, so no other writer mistakes it for absent; only a save landing between the last
 *  compare and the rename or removal is still replaced, as Node has no compare-and-swap. */
async function publishIfUnchanged(
  target: string,
  expected: string | null,
  content: string | null
): Promise<boolean> {
  const unchanged = async (): Promise<boolean> => (await readIfPresent(target)) === expected
  if (content === null) {
    if (!(await unchanged())) {
      return false
    }
    await rm(target, { force: true })
    return true
  }
  const staged = `${target}.${randomUUID()}`
  try {
    await writeFile(staged, content, { mode: 0o600 })
    if (expected === null) {
      return await createFrom(staged, target)
    }
    if (!(await unchanged())) {
      return false
    }
    await rename(staged, target)
    return true
  } finally {
    await rm(staged, { force: true }).catch(() => undefined)
  }
}

/** Links `staged` in as `target` only when no file took that name first. */
async function createFrom(staged: string, target: string): Promise<boolean> {
  try {
    await link(staged, target)
    return true
  } catch (error) {
    if (errnoCodeOrUnknown(error) === 'EEXIST') {
      return false
    }
    if (!isHardLinkUnsupported(error)) {
      throw error
    }
  }
  try {
    await copyFile(staged, target, constants.COPYFILE_EXCL)
    return true
  } catch (error) {
    if (errnoCodeOrUnknown(error) === 'EEXIST') {
      return false
    }
    throw error
  }
}

async function readIfPresent(path: string): Promise<string | null | undefined> {
  try {
    return await readUtf8(path)
  } catch (error) {
    if (isDefinitiveAbsence(error)) {
      return null
    }
    throw error
  }
}

/** Undefined for bytes that aren't UTF-8: written back as text they would come out changed. */
async function readUtf8(path: string): Promise<string | undefined> {
  const bytes = await readFile(path)
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
  } catch {
    return undefined
  }
}
