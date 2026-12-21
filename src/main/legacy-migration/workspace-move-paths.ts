export type WorkspaceMove = { from: string; to: string }

const PATH_CHAR = /[A-Za-z0-9_.-]/

/** Replaces `from` where it is a whole path: not inside a longer name before or after it. */
function replaceWholePath(text: string, from: string, to: string): string {
  if (!text.includes(from)) {
    return text
  }
  let result = ''
  let cursor = 0
  for (let index = text.indexOf(from); index !== -1; index = text.indexOf(from, cursor)) {
    const before = index === 0 ? '' : text[index - 1]
    const end = index + from.length
    const after = end >= text.length ? '' : text[end]
    const startsPath = before === '' || !PATH_CHAR.test(before)
    const endsPath = after === '' || !PATH_CHAR.test(after)
    if (startsPath && endsPath) {
      result += text.slice(cursor, index) + to
      cursor = end
    } else {
      result += text.slice(cursor, end)
      cursor = end
    }
  }
  return result + text.slice(cursor)
}

export function rewriteMovedPathString(text: string, moves: readonly WorkspaceMove[]): string {
  let next = text
  for (const move of moves) {
    next = replaceWholePath(next, move.from, move.to)
  }
  return next
}

/**
 * Saved records name a workspace by its path in values and in keys (`<repo id>::<path>`, a
 * terminal id `<repo id>::<path>@@<id>`). Returns the same object when nothing changed.
 */
export function rewriteMovedPaths<T>(value: T, moves: readonly WorkspaceMove[]): T {
  if (moves.length === 0) {
    return value
  }
  return rewrite(value, moves) as T
}

function rewrite(value: unknown, moves: readonly WorkspaceMove[]): unknown {
  if (typeof value === 'string') {
    return rewriteMovedPathString(value, moves)
  }
  if (Array.isArray(value)) {
    let next: unknown[] | null = null
    for (let index = 0; index < value.length; index += 1) {
      const item = rewrite(value[index], moves)
      if (item !== value[index]) {
        next ??= value.slice()
        next[index] = item
      }
    }
    return next ?? value
  }
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
    let changed = false
    const out: [string, unknown][] = entries.map(([key, item]) => {
      const nextKey = rewriteMovedPathString(key, moves)
      const nextItem = rewrite(item, moves)
      if (nextKey !== key || nextItem !== item) {
        changed = true
      }
      return [nextKey, nextItem]
    })
    return changed ? Object.fromEntries(out) : value
  }
  return value
}
