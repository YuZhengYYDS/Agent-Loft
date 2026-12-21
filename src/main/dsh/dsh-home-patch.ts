/** Edit only Agent Loft's marker-delimited region in the user-owned YAML patch layer. */

import { DSH_HOOK_EXECUTOR_PACKAGE } from './dsh-hook-packages'
import {
  LEGACY_DSH_BLOCK_END,
  LEGACY_DSH_BLOCK_START
} from '../../shared/legacy/orca-persisted-names'
import { LOFT_AGENT_CONFIG_NAMES } from '../../shared/loft-persisted-names'

const START_MARKER = LOFT_AGENT_CONFIG_NAMES.dshBlockStart
const END_MARKER = LOFT_AGENT_CONFIG_NAMES.dshBlockEnd
// 1.7.x's block is still ours: install replaces it and remove strips it.
const MARKER_PAIRS: readonly (readonly [string, string])[] = [
  [START_MARKER, END_MARKER],
  [LEGACY_DSH_BLOCK_START, LEGACY_DSH_BLOCK_END]
]

/** DSH targets patch rows by ID, so keep this stable. */
const MANAGED_ROW_ID = LOFT_AGENT_CONFIG_NAMES.dshRowId

const EMPTY_FLOW_SEQUENCE = '[]'

export type ManagedDshPatchRegion = { startLine: number; endLine: number }

function splitLines(text: string): string[] {
  return text.split('\n')
}

export function findManagedDshPatchRegion(text: string): ManagedDshPatchRegion | null {
  return findManagedDshPatchRegions(splitLines(text))[0] ?? null
}

/** Every managed block (1.8.0's or 1.7.x's), in file order. */
function findManagedDshPatchRegions(lines: readonly string[]): ManagedDshPatchRegion[] {
  const regions: ManagedDshPatchRegion[] = []
  // Use the nearest start marker so orphan starts cannot extend deletion across user rows.
  let open: { startLine: number; end: string } | null = null
  for (const [index, line] of lines.entries()) {
    const trimmed = line.trim()
    const pair = MARKER_PAIRS.find(([start]) => start === trimmed)
    if (pair) {
      open = { startLine: index, end: pair[1] }
    } else if (open && trimmed === open.end) {
      regions.push({ startLine: open.startLine, endLine: index })
      open = null
    }
  }
  return regions
}

/** `lines` without every managed block; `insert` goes where the first one was. */
function replaceRegions(
  lines: readonly string[],
  regions: readonly ManagedDshPatchRegion[],
  insert: readonly string[]
): string[] {
  const next: string[] = []
  let cursor = 0
  for (const [index, region] of regions.entries()) {
    next.push(...lines.slice(cursor, region.startLine))
    if (index === 0) {
      next.push(...insert)
    }
    cursor = region.endLine + 1
  }
  return [...next, ...lines.slice(cursor)]
}

function buildManagedBlock(managedHooksPath: string): string[] {
  return [
    START_MARKER,
    '- insert:',
    `    - id: ${MANAGED_ROW_ID}`,
    `      name: '${DSH_HOOK_EXECUTOR_PACKAGE}'`,
    '      config:',
    `        configPath: ${quoteYamlScalar(managedHooksPath)}`,
    END_MARKER
  ]
}

function quoteYamlScalar(value: string): string {
  return `'${value.replaceAll("'", "''")}'`
}

function unquoteYamlScalar(value: string): string {
  const trimmed = value.trim()
  if (trimmed.startsWith("'") && trimmed.endsWith("'") && trimmed.length >= 2) {
    return trimmed.slice(1, -1).replaceAll("''", "'")
  }
  if (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2) {
    return trimmed.slice(1, -1)
  }
  return trimmed
}

export function readManagedDshHooksConfigPath(text: string): string | undefined {
  const region = findManagedDshPatchRegion(text)
  if (!region) {
    return undefined
  }
  for (const line of splitLines(text).slice(region.startLine + 1, region.endLine)) {
    const match = /^\s*configPath:\s*(.+?)\s*$/.exec(line)
    if (match) {
      return unquoteYamlScalar(match[1])
    }
  }
  return undefined
}

function isBlank(line: string): boolean {
  return line.trim().length === 0
}

function isComment(line: string): boolean {
  return line.trim().startsWith('#')
}

function documentBody(lines: readonly string[]): readonly string[] {
  return lines.filter((line) => !isBlank(line) && !isComment(line))
}

function withoutTrailingComment(line: string): string {
  const hash = line.indexOf('#')
  return (hash === -1 ? line : line.slice(0, hash)).trim()
}

function isEmptyFlowDocument(lines: readonly string[]): boolean {
  const body = documentBody(lines)
  return body.length === 1 && withoutTrailingComment(body[0]) === EMPTY_FLOW_SEQUENCE
}

/** Reject nonempty flow sequences: appending block entries would invalidate the user's patch layer. */
export function isDshPatchFileUnappendable(text: string): boolean {
  const lines = splitLines(text)
  const body = documentBody(lines)
  return body.length > 0 && body[0].trimStart().startsWith('[') && !isEmptyFlowDocument(lines)
}

function withoutTrailingBlanks(lines: readonly string[]): readonly string[] {
  const end = lines.findLastIndex((line) => !isBlank(line))
  return lines.slice(0, end + 1)
}

function joinPreservingTrailingNewline(lines: readonly string[]): string {
  const text = lines.join('\n')
  return text.endsWith('\n') || text.length === 0 ? text : `${text}\n`
}

/** Return null when appending the managed block would make the YAML invalid. */
export function applyManagedDshPatch(text: string, managedHooksPath: string): string | null {
  const lines = splitLines(text)
  const block = buildManagedBlock(managedHooksPath)
  const regions = findManagedDshPatchRegions(lines)
  if (regions.length > 0) {
    return joinPreservingTrailingNewline(replaceRegions(lines, regions, block))
  }
  if (isDshPatchFileUnappendable(text)) {
    return null
  }
  // Drop only the empty [] token; YAML cannot append block entries after a flow sequence.
  const kept = isEmptyFlowDocument(lines)
    ? lines.map((line) =>
        withoutTrailingComment(line) === EMPTY_FLOW_SEQUENCE
          ? line.slice(line.indexOf(EMPTY_FLOW_SEQUENCE) + EMPTY_FLOW_SEQUENCE.length)
          : line
      )
    : lines
  return joinPreservingTrailingNewline([...withoutTrailingBlanks(kept), ...block])
}

export function removeManagedDshPatch(text: string): { text: string; changed: boolean } {
  const lines = splitLines(text)
  const regions = findManagedDshPatchRegions(lines)
  if (regions.length === 0) {
    return { text, changed: false }
  }
  const kept = withoutTrailingBlanks(replaceRegions(lines, regions, []))
  // Restore an empty sequence because a comments-only document is not a patch-entry list.
  const body = kept.every((line) => isBlank(line) || isComment(line))
    ? [...kept, EMPTY_FLOW_SEQUENCE]
    : kept
  return { text: joinPreservingTrailingNewline(body), changed: true }
}
