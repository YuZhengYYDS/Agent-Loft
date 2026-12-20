// C4b property-key allowlist parsing, validation, and report formatting.
import { readFileSync } from 'node:fs'
import { ALLOWLIST_STAGE, STAGES, renameTokens } from './rename-rules.mjs'

export const ALL_APPLY_STAGES = [...STAGES, ALLOWLIST_STAGE]

export const HELP_TEXT = `Usage:
  node config/scripts/rename/orca-to-loft.mjs [report] [--out <prefix>] [--property-allowlist <path>]
  node config/scripts/rename/orca-to-loft.mjs apply --stage <${ALL_APPLY_STAGES.join('|')}> [--property-allowlist <path>] [--patches]
  node config/scripts/rename/orca-to-loft.mjs --help

Options:
  --stage <stage>              Stage to apply (${ALL_APPLY_STAGES.join(', ')}).
  --property-allowlist <path>  Exact old property key allowlist for C4b (required for apply --stage c4b;
                               rejected for c1–c5; optional for report to preview C4b matches).
  --out <prefix>               Report output prefix (default: $TMPDIR/orca-to-loft-report).
  --patches                    Regenerate packaging/windows/*.patch for the applied stage.
  -h, --help                   Show this help message.

Allowlist file format (exact old property key names, transformed via stem rename rules):
  - Plain text: one exact old property key per line (# comments and blank lines ignored, trimmed).
      # Safe in-memory keys
      orcaHoverState
      orca-panel-key
  - JSON: an array of exact old property key strings.
      ["orcaHoverState", "orca-panel-key"]

C4b semantics:
  - Renames ONLY exact allowlisted keys in JS/TS/JSON property positions (object/JSON keys,
    member/bracket access, interface/type/Record/Pick/Omit/class/Zod members, destructuring).
  - Object/destructuring shorthand \`{ orcaY }\` and \`const { orcaY } = obj\` expand to
    \`{ loftY: orcaY }\` so local variable bindings stay valid and reruns remain idempotent.
  - Never touches non-property matches, non-allowlisted property keys, comments, or Markdown docs.
`

/**
 * Parses a C4b property-key allowlist from plain text (one exact old key per line; `#` comments
 * and blank lines ignored) or a JSON array of strings. Strictly validates every entry.
 */
export function parsePropertyAllowlist(text, source = 'allowlist') {
  const trimmed = text.trim()
  if (!trimmed) {
    throw new Error(`${source}: allowlist is empty`)
  }
  const isJson = source.endsWith('.json') || trimmed.startsWith('[') || trimmed.startsWith('{')
  let rawEntries
  if (isJson) {
    let parsed
    try {
      parsed = JSON.parse(trimmed)
    } catch (err) {
      throw new Error(`${source}: invalid JSON (${err.message})`)
    }
    if (!Array.isArray(parsed)) {
      throw new Error(`${source}: JSON allowlist must be an array of property key strings`)
    }
    rawEntries = parsed.map((entry, idx) => ({ entry, where: `index ${idx}` }))
  } else {
    rawEntries = []
    const lines = text.split(/\r?\n/)
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim()
      if (!line || line.startsWith('#')) {
        continue
      }
      rawEntries.push({ entry: line, where: `line ${i + 1}` })
    }
  }
  if (rawEntries.length === 0) {
    throw new Error(`${source}: allowlist contains no property keys`)
  }
  const keys = new Set()
  for (const { entry, where } of rawEntries) {
    if (typeof entry !== 'string') {
      throw new Error(`${source} (${where}): expected a string property key`)
    }
    const key = entry.trim()
    if (!key) {
      throw new Error(`${source} (${where}): empty property key`)
    }
    if (key !== entry) {
      throw new Error(
        `${source} (${where}): property key ${JSON.stringify(entry)} has leading or trailing whitespace`
      )
    }
    if (/\s/.test(key) || key.includes('->') || key.includes('→')) {
      throw new Error(
        `${source} (${where}): invalid property key ${JSON.stringify(key)} (provide one exact old key name per entry)`
      )
    }
    if (renameTokens(key) === key) {
      throw new Error(
        `${source} (${where}): key ${JSON.stringify(key)} has no renameable Orca stem`
      )
    }
    if (keys.has(key)) {
      throw new Error(`${source} (${where}): duplicate property key ${JSON.stringify(key)}`)
    }
    keys.add(key)
  }
  return keys
}

export function loadPropertyAllowlist(filePath) {
  let text
  try {
    text = readFileSync(filePath, 'utf8')
  } catch (err) {
    throw new Error(`Cannot read --property-allowlist ${filePath}: ${err.message}`)
  }
  return parsePropertyAllowlist(text, filePath)
}

export function summarizeAllowlistStats(keyStats) {
  return {
    totalKeys: keyStats.size,
    matchedKeys: [...keyStats.entries()]
      .filter(([, v]) => v.matches > 0)
      .sort((a, b) => b[1].matches - a[1].matches || a[0].localeCompare(b[0]))
      .map(([k, v]) => ({
        key: k,
        to: renameTokens(k),
        matches: v.matches,
        files: v.files.size
      })),
    unmatchedKeys: [...keyStats.entries()]
      .filter(([, v]) => v.matches === 0)
      .map(([k]) => k)
      .sort((a, b) => a.localeCompare(b))
  }
}

export function formatAllowlistMarkdown(pa) {
  const lines = [
    '',
    '## C4b property allowlist',
    '',
    `${pa.matchedKeys.length}/${pa.totalKeys} allowlist keys matched (${pa.unmatchedKeys.length} with 0 matches).`,
    ''
  ]
  if (pa.matchedKeys.length) {
    lines.push('| Old key | New key | Matches | Files |', '|---|---|---:|---:|')
    for (const item of pa.matchedKeys) {
      lines.push(`| \`${item.key}\` | \`${item.to}\` | ${item.matches} | ${item.files} |`)
    }
  }
  if (pa.unmatchedKeys.length) {
    lines.push('', '### Unmatched allowlist keys (0 matches)', '')
    for (const k of pa.unmatchedKeys) {
      lines.push(`- \`${k}\``)
    }
  }
  return lines
}

export function printAllowlistReport(stageStats, pa) {
  console.log(
    `${ALLOWLIST_STAGE}: ${stageStats.matches} matches in ${stageStats.files} files (${pa.matchedKeys.length}/${pa.totalKeys} allowlist keys matched)`
  )
  if (pa.matchedKeys.length) {
    console.log(`  matched keys (${pa.matchedKeys.length}):`)
    for (const item of pa.matchedKeys) {
      console.log(`    ${item.key} → ${item.to}: ${item.matches} matches in ${item.files} files`)
    }
  } else {
    console.log('  matched keys (0): (none)')
  }
  if (pa.unmatchedKeys.length) {
    console.log(`  unmatched keys (${pa.unmatchedKeys.length}):`)
    for (const kName of pa.unmatchedKeys) {
      console.log(`    ${kName}`)
    }
  } else {
    console.log('  unmatched keys (0): (none)')
  }
}
