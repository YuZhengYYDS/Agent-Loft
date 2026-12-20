#!/usr/bin/env node
// Static inventory of user-reachable features, compared under the Orca → Agent Loft rename map.
// Usage:
//   node config/scripts/feature-inventory/feature-inventory.mjs [--root <dir>] [--raw] [--informational]
//   node config/scripts/feature-inventory/feature-inventory.mjs diff <old.json> <new.json>
//   node config/scripts/feature-inventory/feature-inventory.mjs check     fails on anything missing from the baseline
//   node config/scripts/feature-inventory/feature-inventory.mjs update-baseline
// Compare two releases: `git archive v1.7.0 | tar -x -C /tmp/v170`, dump both trees with --raw, then diff.
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { pathToFileURL } from 'node:url'
import {
  balanced,
  stringLiterals,
  stripComments,
  topLevelEntries,
  typeKeys
} from './source-text.mjs'

const HERE = import.meta.dirname
export const BASELINE_PATH = path.join(HERE, 'feature-inventory.baseline.json')
const REPO_ROOT = path.resolve(HERE, '../../..')

// Categories the guard enforces; the rest are reported but too noisy to fail on (copy edits, refactors).
export const GUARDED_CATEGORIES = [
  'settings.keys',
  'settings.defaults',
  'settings.sections',
  'settings.components',
  'settings.labels',
  'ipc.channels',
  'rpc.methods',
  'cli.commands',
  'cli.flags',
  'automations.eventKinds',
  'enums',
  'skills',
  'agents.detectCommands',
  'env.names',
  'wiring.calls',
  'network.urls',
  'modules'
]

// orca/Orca/ORCA, orcad/loftd and agent-loft/agentLoft/AGENT_LOFT all collapse to one spelling, so a
// renamed item counts as kept (config/scripts/rename/orca-to-loft.mjs: Orcad → Loftd, @orca/ → @agent-loft/).
export function normalizeName(value) {
  return value
    .replace(/agent[-_ ]?loft[-_ ]?daemon/gi, 'loft-daemon')
    .replace(/orcad(?![a-z])/gi, 'loft-daemon')
    .replace(/loftd(?![a-z])/gi, 'loft-daemon')
    .replace(/agent[-_ ]?loft/gi, 'loft')
    .replace(/orca/gi, 'loft')
    .replace(/loft/gi, 'loft')
}

const SOURCE_EXT = /\.(?:[cm]?ts|tsx|[cm]?js)$/
const NON_PRODUCTION =
  /(?:^|\/)(?:__tests__|__fixtures__|__mocks__|test-support|testing|fixtures)(?:\/|$)|(?:\.(?:test|spec|test-harness|performance\.test|e2e)|[.-](?:test-)?fixture)\.[cm]?[jt]sx?$|\.d\.ts$/

function walk(root, rel, out) {
  const abs = path.join(root, rel)
  if (!existsSync(abs)) {
    return out
  }
  for (const entry of readdirSync(abs, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name.startsWith('.')) {
      continue
    }
    const child = rel ? `${rel}/${entry.name}` : entry.name
    if (entry.isDirectory()) {
      walk(root, child, out)
    } else if (entry.isFile()) {
      out.push(child)
    }
  }
  return out
}

function productionSources(root, dirs) {
  return dirs
    .flatMap((dir) => walk(root, dir, []))
    .filter((file) => SOURCE_EXT.test(file) && !NON_PRODUCTION.test(file))
    .sort()
}

function read(root, rel) {
  const abs = path.join(root, rel)
  return existsSync(abs) ? stripComments(readFileSync(abs, 'utf8')) : ''
}

// Top-level type declarations across src/shared, by name, so intersections can be followed.
function typeDeclarations(root) {
  const declarations = new Map()
  for (const file of productionSources(root, ['src/shared'])) {
    const text = read(root, file)
    const starts = [
      ...text.matchAll(/^(?:export )?(?:type|interface) (\w+)\b[^=\n{]*(?:=|(?=\{))/gm)
    ]
    for (const m of starts) {
      const from = m.index + m[0].length
      const rest = text.slice(from)
      const end =
        /\n(?=(?:export |import |type |interface |function |const |let |class |declare |\}|$))/.exec(
          rest
        )
      declarations.set(m[1], [
        ...(declarations.get(m[1]) ?? []),
        end ? rest.slice(0, end.index) : rest
      ])
    }
  }
  return declarations
}

// Keys of a type built from object literals and intersections of other named types.
function resolveTypeKeys(root, name) {
  const declarations = typeDeclarations(root)
  const keys = new Set()
  const seen = new Set()
  const visit = (typeName) => {
    if (seen.has(typeName) || !declarations.has(typeName)) {
      return
    }
    seen.add(typeName)
    for (const definition of declarations.get(typeName)) {
      let outside = ''
      for (let i = 0; i < definition.length; i++) {
        if (definition[i] === '{') {
          const body = balanced(definition, i)
          for (const key of typeKeys(body)) {
            keys.add(key)
          }
          i += body.length + 1
        } else if (definition[i] === '<') {
          // Generic arguments (Pick<GlobalSettings, ...>, Record<...>) add no keys of their own.
          let depth = 0
          for (; i < definition.length; i++) {
            if (definition[i] === '<') {
              depth++
            } else if (definition[i] === '>' && definition[i - 1] !== '=' && --depth === 0) {
              break
            }
          }
        } else {
          outside += definition[i]
        }
      }
      for (const m of outside.matchAll(/\b([A-Z]\w*)\b/g)) {
        visit(m[1])
      }
    }
  }
  visit(name)
  return keys
}

function settingsInventory(root) {
  const keys = new Set()
  const defaults = new Set()
  const settingsDir = 'src/shared/settings'
  for (const key of resolveTypeKeys(root, 'GlobalSettings')) {
    keys.add(`GlobalSettings.${key}`)
  }
  const defaultsFile = read(root, `${settingsDir}/default-global-settings.ts`)
  const ret = /function buildDefaultSettings[\s\S]*?\breturn \{/.exec(defaultsFile)
  if (ret) {
    for (const { key, value } of topLevelEntries(
      balanced(defaultsFile, ret.index + ret[0].length - 1)
    )) {
      defaults.add(`GlobalSettings.${key}=${value.slice(0, 160)}`)
    }
  }
  for (const file of productionSources(root, [settingsDir])) {
    const text = read(root, file)
    for (const m of text.matchAll(/export const (DEFAULT_[A-Z0-9_]+)\s*(?::[^=]+)?=\s*\{/g)) {
      for (const { key, value } of topLevelEntries(balanced(text, m.index + m[0].length - 1))) {
        defaults.add(`${m[1]}.${key}=${value.slice(0, 160)}`)
      }
    }
  }

  const settingsUi = 'src/renderer/src/components/settings'
  const sections = new Set()
  for (const file of walk(root, `${settingsUi}/navigation`, [])) {
    if (!/settings-navigation-.*\.ts$/.test(file) || NON_PRODUCTION.test(file)) {
      continue
    }
    for (const m of read(root, file).matchAll(/\bid:\s*'([^']+)'/g)) {
      sections.add(m[1])
    }
  }
  const components = new Set(
    walk(root, settingsUi, [])
      .filter((file) => file.endsWith('.tsx') && !NON_PRODUCTION.test(file))
      .map((file) => file.slice(settingsUi.length + 1))
  )
  const labels = new Set()
  const labelText = read(root, `${settingsUi}/search/setting-labels.ts`)
  const labelsAt = /SETTING_LABELS[^=]*=\s*\{/.exec(labelText)
  if (labelsAt) {
    for (const { key } of topLevelEntries(
      balanced(labelText, labelsAt.index + labelsAt[0].length - 1)
    )) {
      labels.add(key)
    }
  }
  return {
    'settings.keys': keys,
    'settings.defaults': defaults,
    'settings.sections': sections,
    'settings.components': components,
    'settings.labels': labels
  }
}

function ipcInventory(root) {
  const channels = new Set()
  for (const file of productionSources(root, ['src/main', 'src/preload'])) {
    const text = read(root, file)
    for (const m of text.matchAll(
      /\bipc(?:Main|Renderer)\.(?:handle|handleOnce|on|once|invoke|send|sendSync|removeHandler)\(\s*(['"`])([^'"`$]+)\1/g
    )) {
      channels.add(m[2])
    }
  }
  return { 'ipc.channels': channels }
}

function rpcInventory(root) {
  const methods = new Set()
  for (const file of productionSources(root, ['src/main/runtime/rpc'])) {
    const text = read(root, file)
    for (const m of text.matchAll(/\bdefineMethod\w*\(\s*\{\s*name:\s*'([^']+)'/g)) {
      methods.add(m[1])
    }
  }
  const catalog = read(root, 'src/shared/rpc-contract/rpc-params-catalog.generated.ts')
  for (const m of catalog.matchAll(/^\s{2}'([a-zA-Z][\w.-]*)':/gm)) {
    methods.add(m[1])
  }
  return { 'rpc.methods': methods }
}

function cliInventory(root) {
  const files = productionSources(root, ['src/cli', 'src/shared/cli'])
  const arrays = new Map()
  const aliases = new Map()
  const specTexts = []
  for (const file of files) {
    const text = read(root, file)
    for (const m of text.matchAll(/\bconst (\w+)\s*(?::[^=]+)?=\s*\[/g)) {
      arrays.set(m[1], balanced(text, m.index + m[0].length - 1))
    }
    for (const m of text.matchAll(/\b(\w+) as (\w+)\b/g)) {
      aliases.set(m[2], m[1])
    }
    if (file.startsWith('src/cli/specs/') || /command-specs?\.ts$/.test(file)) {
      specTexts.push(text)
    }
  }
  const resolveFlags = (body, seen = new Set()) => {
    const flags = stringLiterals(body)
    for (const m of body.matchAll(/\.\.\.(\w+)/g)) {
      const name = aliases.get(m[1]) ?? m[1]
      if (seen.has(name)) {
        continue
      }
      seen.add(name)
      if (arrays.has(name)) {
        flags.push(...resolveFlags(arrays.get(name), seen))
      } else {
        flags.push(`...${name}`)
      }
    }
    return flags
  }
  const commands = new Set()
  const flags = new Set()
  for (const text of specTexts) {
    const pathMatches = [...text.matchAll(/\bpath:\s*\[/g)]
    pathMatches.forEach((m, index) => {
      const command = stringLiterals(balanced(text, m.index + m[0].length - 1)).join(' ')
      if (!command) {
        return
      }
      commands.add(command)
      const end = pathMatches[index + 1]?.index ?? text.length
      const block = text.slice(m.index, end)
      const at = /\ballowedFlags:\s*\[/.exec(block)
      if (at) {
        for (const flag of resolveFlags(balanced(block, at.index + at[0].length - 1))) {
          flags.add(`${command} --${flag}`)
        }
      }
    })
  }
  return { 'cli.commands': commands, 'cli.flags': flags }
}

function automationInventory(root) {
  const kinds = new Set()
  const text = read(root, 'src/shared/automation-event-triggers.ts')
  const at = /AUTOMATION_EVENT_KINDS\s*=\s*\{/.exec(text)
  if (at) {
    for (const { key, value } of topLevelEntries(balanced(text, at.index + at[0].length - 1))) {
      for (const event of stringLiterals(value)) {
        kinds.add(`${key}.${event}`)
      }
    }
  }
  return { 'automations.eventKinds': kinds }
}

// Exported string-literal unions and `as const` lists: trigger kinds, schedule presets, agent ids, modes.
function enumInventory(root) {
  const items = new Set()
  for (const file of productionSources(root, ['src/shared'])) {
    const text = read(root, file)
    for (const m of text.matchAll(
      /export type (\w+)\s*=\s*((?:\s*\|?\s*'[^'\n]*')+)(?=\s*(?:$|[\n;]))/gm
    )) {
      for (const member of stringLiterals(m[2])) {
        items.add(`${m[1]}:${member}`)
      }
    }
    for (const m of text.matchAll(/export const (\w+)\s*(?::[^=]+)?=\s*\[/g)) {
      const body = balanced(text, m.index + m[0].length - 1)
      const after = text.slice(
        m.index + m[0].length + body.length,
        m.index + m[0].length + body.length + 12
      )
      if (!/^\]\s*as const/.test(after) || /[{(]/.test(body)) {
        continue
      }
      for (const member of stringLiterals(body)) {
        items.add(`${m[1]}:${member}`)
      }
    }
  }
  return { enums: items }
}

function skillInventory(root) {
  const skills = new Set()
  for (const dir of ['skills', 'resources']) {
    for (const file of walk(root, dir, [])) {
      if (file.endsWith('/SKILL.md')) {
        skills.add(path.posix.dirname(file))
      }
    }
  }
  return { skills }
}

function agentInventory(root) {
  const commands = new Set()
  const text = read(root, 'src/shared/agent-launch/catalog/tui-agent-config.ts')
  const at = /TUI_AGENT_CONFIG[^=]*=\s*\{/.exec(text)
  if (at) {
    for (const { key, value } of topLevelEntries(balanced(text, at.index + at[0].length - 1))) {
      const detect = /detectCmd:\s*'([^']+)'/.exec(value)
      commands.add(`${key}=${detect ? detect[1] : '?'}`)
    }
  }
  return { 'agents.detectCommands': commands }
}

function envInventory(root) {
  const names = new Set()
  for (const file of productionSources(root, [
    'src',
    'packaging',
    'native',
    'resources',
    'skills'
  ])) {
    const text = read(root, file)
    for (const m of text.matchAll(/\b((?:ORCA|LOFT|AGENT_LOFT)_[A-Z0-9_]*[A-Z0-9])\b/g)) {
      names.add(m[1])
    }
    // Shell readers built from a suffix (loft-env-preamble) never spell the full name.
    for (const m of text.matchAll(/\bposixLoftEnv(?:Value|Presence)\(\s*(\[[^\]]*\]|'[^']*')/g)) {
      for (const suffix of stringLiterals(m[1])) {
        names.add(`AGENT_LOFT_${suffix}`)
      }
    }
  }
  return { 'env.names': names }
}

// Start-up and registration calls that are actually made (a function still defined but never called
// drops out), plus every URL the app talks to, e.g. the Agent Loft release feed.
function wiringInventory(root) {
  const calls = new Set()
  const urls = new Set()
  const starter =
    /(?<![\w.$]|function\s)((?:start|register|install|ensure|activate|schedule|setup|init|bootstrap)[A-Z]\w*)\s*\(/g
  for (const file of productionSources(root, ['src/main', 'src/preload', 'src/cli'])) {
    const text = read(root, file)
    for (const m of text.matchAll(starter)) {
      calls.add(m[1])
    }
    for (const m of text.matchAll(/\b(\w+)\(\)\.activate\(\)/g)) {
      calls.add(`${m[1]}().activate()`)
    }
  }
  for (const file of productionSources(root, ['src/main', 'src/shared', 'src/cli'])) {
    for (const m of read(root, file).matchAll(/['"`](https:\/\/[^'"`\s$]+)/g)) {
      urls.add(m[1])
    }
  }
  return { 'wiring.calls': calls, 'network.urls': urls }
}

function moduleInventory(root) {
  const modules = new Set()
  for (const dir of [
    'src/main',
    'src/shared',
    'src/cli',
    'src/preload',
    'src/renderer/src/components'
  ]) {
    const abs = path.join(root, dir)
    if (!existsSync(abs)) {
      continue
    }
    for (const name of readdirSync(abs)) {
      if (statSync(path.join(abs, name)).isDirectory() && !NON_PRODUCTION.test(`${name}/`)) {
        modules.add(`${dir}/${name}`)
      }
    }
  }
  return { modules }
}

// Informational: every production file, and every English UI string key.
function informationalInventory(root) {
  const files = new Set(
    productionSources(root, ['src', 'packaging', 'native', 'skills', 'resources'])
  )
  const keys = new Set()
  const en = path.join(root, 'src/renderer/src/i18n/locales/en.json')
  if (existsSync(en)) {
    const flatten = (value, prefix) => {
      if (value && typeof value === 'object') {
        for (const [key, child] of Object.entries(value)) {
          flatten(child, prefix ? `${prefix}.${key}` : key)
        }
      } else {
        keys.add(prefix)
      }
    }
    flatten(JSON.parse(readFileSync(en, 'utf8')), '')
  }
  return { 'info.sourceFiles': files, 'info.i18nKeys': keys }
}

export function buildInventory(root = REPO_ROOT, { normalize = true, informational = false } = {}) {
  const parts = {
    ...settingsInventory(root),
    ...ipcInventory(root),
    ...rpcInventory(root),
    ...cliInventory(root),
    ...automationInventory(root),
    ...enumInventory(root),
    ...skillInventory(root),
    ...agentInventory(root),
    ...envInventory(root),
    ...wiringInventory(root),
    ...moduleInventory(root),
    ...(informational ? informationalInventory(root) : {})
  }
  const result = {}
  for (const [category, values] of Object.entries(parts)) {
    result[category] = [
      ...new Set([...values].map((v) => (normalize ? normalizeName(v) : v)))
    ].sort()
  }
  return result
}

export function diffInventories(before, after) {
  const report = {}
  for (const category of new Set([...Object.keys(before), ...Object.keys(after)])) {
    const old = new Set((before[category] ?? []).map(normalizeName))
    const now = new Set((after[category] ?? []).map(normalizeName))
    const removed = [...old].filter((v) => !now.has(v)).sort()
    const added = [...now].filter((v) => !old.has(v)).sort()
    report[category] = { before: old.size, after: now.size, removed, added }
  }
  return report
}

// Only removals fail; a changed settings default shows up as its old `key=value` being removed.
export function checkAgainstBaseline(root = REPO_ROOT) {
  const baseline = JSON.parse(readFileSync(BASELINE_PATH, 'utf8'))
  const current = buildInventory(root)
  const report = diffInventories(baseline, current)
  const failures = []
  for (const category of GUARDED_CATEGORIES) {
    const { removed = [] } = report[category] ?? {}
    if (!baseline[category]) {
      failures.push(`${category}: missing from baseline`)
    }
    if ((current[category] ?? []).length === 0) {
      failures.push(`${category}: extractor found nothing`)
    }
    for (const item of removed) {
      failures.push(`${category}: ${item}`)
    }
  }
  return { failures, report }
}

function main(argv) {
  const subcommands = ['diff', 'check', 'update-baseline']
  const command = subcommands.includes(argv[0]) ? argv[0] : 'dump'
  const rest = command === 'dump' ? argv : argv.slice(1)
  const option = (name) => {
    const index = rest.indexOf(name)
    return index === -1 ? undefined : rest[index + 1]
  }
  if (command === 'diff') {
    const [before, after] = rest
    const report = diffInventories(
      JSON.parse(readFileSync(before, 'utf8')),
      JSON.parse(readFileSync(after, 'utf8'))
    )
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`)
    return 0
  }
  if (command === 'check') {
    const { failures } = checkAgainstBaseline(path.resolve(option('--root') ?? REPO_ROOT))
    if (failures.length) {
      process.stderr.write(
        `Features missing compared with ${path.relative(process.cwd(), BASELINE_PATH)}:\n  ${failures.join('\n  ')}\n` +
          'If a removal is intended, run `node config/scripts/feature-inventory/feature-inventory.mjs update-baseline` and say why in the PR.\n'
      )
      return 1
    }
    process.stdout.write('Feature inventory matches the baseline (no removals).\n')
    return 0
  }
  if (command === 'update-baseline') {
    const inventory = buildInventory(REPO_ROOT)
    const guarded = Object.fromEntries(GUARDED_CATEGORIES.map((c) => [c, inventory[c]]))
    writeFileSync(BASELINE_PATH, `${JSON.stringify(guarded, null, 2)}\n`)
    process.stdout.write(`Wrote ${path.relative(process.cwd(), BASELINE_PATH)}\n`)
    return 0
  }
  const root = path.resolve(option('--root') ?? REPO_ROOT)
  const inventory = buildInventory(root, {
    normalize: !rest.includes('--raw'),
    informational: rest.includes('--informational')
  })
  process.stdout.write(`${JSON.stringify(inventory, null, 1)}\n`)
  return 0
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = main(process.argv.slice(2))
}
