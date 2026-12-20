import { existsSync, readFileSync, realpathSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { applyEdits, parseTree, type Edit, type ParseError } from 'jsonc-parser'
import { editJsoncPath, findActiveJsonNode, removeJsonNode } from '../../../json/jsonc-edit'
import { splitByteOrderMark } from '../../../text/byte-order-mark'
import {
  writeCanonicalOpenCodePluginAtomically,
  writeOverlayOpenCodePluginAtomically
} from './opencode-plugin-atomic-write'

export class InvalidOpenCodeTuiConfigError extends Error {}

/** Register 1.x's explicit TUI entry without changing other settings or overlay targets. */
export function registerOpenCodeTuiPlugin(
  configDir: string,
  entry: string,
  ownership: 'canonical' | 'overlay'
): void {
  const configPath =
    ['tui.jsonc', 'tui.json'].map((name) => join(configDir, name)).find(existsSync) ??
    join(configDir, 'tui.json')
  const raw = existsSync(configPath) ? readFileSync(configPath, 'utf8') : '{}\n'
  const { bom, text } = splitByteOrderMark(raw)
  const errors: ParseError[] = []
  const root = parseTree(text, errors, { allowTrailingComma: true })
  if (errors.length || root?.type !== 'object') {
    throw new InvalidOpenCodeTuiConfigError('Cannot register OpenCode TUI plugin in invalid config')
  }
  const list = findActiveJsonNode(root, ['plugin'])
  if (list && list.type !== 'array') {
    throw new InvalidOpenCodeTuiConfigError(
      'Cannot register OpenCode TUI plugin in invalid plugin list'
    )
  }
  const sourceDir = existsSync(configPath) ? dirname(realpathSync(configPath)) : configDir
  const plugin = pathToFileURL(entry).href
  const rebase = (item: string): string =>
    ownership === 'overlay' && /^\.{1,2}[\\/]/.test(item)
      ? pathToFileURL(resolve(sourceDir, item)).href
      : item
  // Edit single elements: replacing the whole list would drop the user's comments inside it.
  const edits: Edit[] = []
  let registered = false
  for (const item of list?.children ?? []) {
    const node = item.type === 'array' ? item.children?.[0] : item
    if (node?.type !== 'string') {
      continue
    }
    const value = rebase(node.value)
    registered ||= node === item && value === plugin
    if (value !== node.value) {
      edits.push({ offset: node.offset, length: node.length, content: JSON.stringify(value) })
    }
  }
  const rebased = applyEdits(text, edits)
  const updated = registered
    ? rebased
    : editJsoncPath(rebased, list ? ['plugin', -1] : ['plugin'], list ? plugin : [plugin])
  if (updated === text) {
    return
  }
  const write =
    ownership === 'canonical'
      ? writeCanonicalOpenCodePluginAtomically
      : writeOverlayOpenCodePluginAtomically
  write(configPath, bom + updated)
}

/** Drops `entry` from 1.x's TUI plugin list, keeping every other item and comment. */
export function unregisterOpenCodeTuiPlugin(
  configDir: string,
  entry: string,
  ownership: 'canonical' | 'overlay'
): void {
  const href = pathToFileURL(entry).href
  for (const configPath of ['tui.jsonc', 'tui.json'].map((name) => join(configDir, name))) {
    if (!existsSync(configPath)) {
      continue
    }
    const { bom, text } = splitByteOrderMark(readFileSync(configPath, 'utf8'))
    const errors: ParseError[] = []
    const list = findActiveJsonNode(parseTree(text, errors, { allowTrailingComma: true }), [
      'plugin'
    ])
    if (errors.length || list?.type !== 'array') {
      continue
    }
    const items = list.children ?? []
    let next = text
    // Back to front: a removal only edits text after the previous item.
    for (let index = items.length - 1; index >= 0; index--) {
      if (items[index].type === 'string' && items[index].value === href) {
        next = removeJsonNode(next, items[index], items[index - 1])
      }
    }
    if (next !== text) {
      const write =
        ownership === 'canonical'
          ? writeCanonicalOpenCodePluginAtomically
          : writeOverlayOpenCodePluginAtomically
      write(configPath, bom + next)
    }
  }
}
