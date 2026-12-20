#!/usr/bin/env node
// Orca → Agent Loft rename for 1.8.0 (plan: one mechanical stage per PR, C1–C5, each re-run on a fresh main).
//
//   node config/scripts/rename/orca-to-loft.mjs [report] [--out <prefix>]
//       Writes <prefix>.json and <prefix>.md (default: $TMPDIR/orca-to-loft-report): every match by stage,
//       category and target. Changes no files.
//   node config/scripts/rename/orca-to-loft.mjs apply --stage <c1|c2|c3|c4|c5> [--patches] [--out <prefix>]
//       Rewrites the working tree for one stage (C2 also moves files with git). Needs a clean tree.
//       Deterministic: running it again, or on a fresh main with the same content, gives the same result.
//       --patches regenerates packaging/windows/*.patch for the same stage (see below).
//
// Stages (naming table in rename-rules.mjs):
//   c1 @orca/* → @agent-loft/* (package.json, lockfile, imports). Update the offline deps cache links too.
//   c2 orca-*/orcad-* paths → loft-*/loftd-*; import specifiers and repo paths in baselines and configs follow.
//      Regenerate config/*-baseline.txt style lists after it if their checks complain.
//   c3 identifiers: Orca→Loft, orca→loft, Orcad→Loftd, orcad→loftd, ORCA_→LOFT_, ORCAD_→LOFTD_ (not env names).
//   c4 strings that are not persisted: DOM events (orca:x → loft:x), IPC channels, i18n keys, CSS classes,
//      URL schemes (orca-preview → agent-loft-preview); a lone "Orca" in text becomes "Agent Loft".
//   c5 comments and docs, same rules; then regenerate src/cli/skills/bundled-skill-guides.ts
//      (node config/scripts/skills/bundle-generation/generate-bundled-skill-guides.mjs).
//
// Never touched (category in the report): persisted names (any overlap with a value in
// src/shared/legacy/orca-persisted-names.ts; the M-line migrates them), env names (ORCA_*; loft-env.ts
// compatibility layer), plugin SDK names (M4), keep-list (pinned helpers' ORCA_COMPUTER_USE_*,
// TrustedOrcaApplication, stablyai/orca links, GNOME Orca, upstream runtime names, attribution) and
// excluded paths (rename-rules.mjs EXCLUDED). "bare-orca", "discriminant", "regex", "collision" and
// "specifier-unresolved" are left for a person to decide.
//
// Windows patches (packaging/windows/*.patch, applied in name order on top of the tree):
//   apply --stage <s> --patches checks out HEAD in a temporary worktree, applies the patches one by one,
//   snapshots the files they touch after each one, runs the stage on every snapshot (with that tree's path
//   map) and writes each patch again as the diff between consecutive transformed snapshots. Then it runs
//   `git apply --check` with every patch, alone and as a series, on the transformed working tree.
import { execFileSync } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { pathToFileURL } from 'node:url'
import { analyzeFile, applyMatches, codeWords } from './rename-match.mjs'
import {
  FROZEN_FILE,
  STAGES,
  STAGE_TITLES,
  buildPathMap,
  collectEnvNames,
  frozenValuesFrom,
  PLUGIN_SDK_TARGETS
} from './rename-rules.mjs'

const REPO_ROOT = path.resolve(import.meta.dirname, '../../..')
const HAS_STEM = /orca|Orca|ORCA/

function git(root, args, opts = {}) {
  return execFileSync('git', args, { cwd: root, maxBuffer: 1 << 30, encoding: 'utf8', ...opts })
}

function trackedFiles(root) {
  return git(root, ['ls-files', '-z', '--cached'])
    .split('\0')
    .filter(Boolean)
    .filter((f) => existsSync(path.join(root, f)))
}

function readText(root, file) {
  let buf
  try {
    buf = readFileSync(path.join(root, file))
  } catch {
    return null
  }
  if (buf.subarray(0, 8000).includes(0)) {
    return null
  }
  return buf.toString('utf8')
}

function dirMapFrom(map) {
  const dirs = new Map()
  for (const [from, to] of map) {
    const a = from.split('/')
    const b = to.split('/')
    for (let i = 1; i < a.length; i++) {
      const oldDir = a.slice(0, i).join('/')
      const newDir = b.slice(0, i).join('/')
      if (oldDir !== newDir && !dirs.has(oldDir)) {
        dirs.set(oldDir, newDir)
      }
    }
  }
  return dirs
}

/** Everything one stage needs about a tree. `texts` holds the files that mention orca. */
export function loadTree(root, { files = trackedFiles(root), extraEnvNames = [] } = {}) {
  const texts = new Map()
  for (const file of files) {
    const text = readText(root, file)
    if (text !== null && HAS_STEM.test(text)) {
      texts.set(file, text)
    }
  }
  return treeContext(files, texts, extraEnvNames)
}

export function treeContext(files, texts, extraEnvNames = []) {
  const frozenText = texts.get(FROZEN_FILE) ?? ''
  const frozen = frozenValuesFrom(frozenText)
  const { map, collisions } = buildPathMap(files, frozen)
  return {
    files: new Set(files),
    texts,
    frozen,
    pathMap: map,
    pathCollisions: collisions,
    dirMap: dirMapFrom(map),
    topLevel: new Set(files.map((f) => f.split('/')[0])),
    envNames: new Set([...collectEnvNames(texts.values()), ...extraEnvNames])
  }
}

export function analyzeTree(ctx, only = null) {
  const results = new Map()
  for (const [file, text] of ctx.texts) {
    if (only && !only.has(file)) {
      continue
    }
    results.set(file, analyzeFile(file, text, { ...ctx, fileWords: codeWords(file, text) }))
  }
  return results
}

/** New path and content of each file for `stage`; files whose content and path stay are omitted. */
export function transformTree(ctx, stage, readFile, only = null) {
  const out = new Map()
  const analyzed = analyzeTree(ctx, only)
  for (const [file, matches] of analyzed) {
    const text = ctx.texts.get(file)
    const next = applyMatches(text, matches, stage)
    const to = stage === 'c2' ? (ctx.pathMap.get(file) ?? file) : file
    if (next !== text || to !== file) {
      out.set(file, { to, text: next })
    }
  }
  if (stage === 'c2') {
    for (const [from, to] of ctx.pathMap) {
      if (out.has(from) || (only && !only.has(from))) {
        continue
      }
      out.set(from, { to, text: null, read: () => readFile(from) })
    }
  }
  return out
}

// -----------------------------------------------------------------------------------------------
// Report

function summarize(ctx) {
  const analyzed = analyzeTree(ctx)
  const stages = Object.fromEntries(
    STAGES.map((s) => [s, { matches: 0, files: new Set(), categories: {}, tokens: {} }])
  )
  const held = {}
  const fileCounts = {}
  for (const [file, matches] of analyzed) {
    for (const m of matches) {
      const key = `${m.from} → ${m.to ?? '(unchanged)'}`
      if (m.stage) {
        const s = stages[m.stage]
        s.matches++
        s.files.add(file)
        s.categories[m.category] = (s.categories[m.category] ?? 0) + 1
        s.tokens[key] = (s.tokens[key] ?? 0) + 1
        fileCounts[file] ??= {}
        fileCounts[file][m.stage] = (fileCounts[file][m.stage] ?? 0) + 1
      } else {
        const h = (held[m.category] ??= { matches: 0, files: new Set(), tokens: {}, samples: [] })
        h.matches++
        h.files.add(file)
        h.tokens[key] = (h.tokens[key] ?? 0) + 1
        if (h.samples.length < 40 && !h.samples.some((x) => x.startsWith(`${file}:`))) {
          const line = ctx.texts.get(file).slice(0, m.start).split('\n').length
          h.samples.push(`${file}:${line} ${m.from}`)
        }
      }
    }
  }
  stages.c2.moves = ctx.pathMap.size
  stages.c2.dirs = [...ctx.dirMap].filter(
    ([a, b]) => path.posix.basename(a) !== path.posix.basename(b)
  ).length
  const top = (o, n) =>
    Object.entries(o)
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, n)
  return {
    stages: Object.fromEntries(
      Object.entries(stages).map(([k, v]) => [
        k,
        {
          title: STAGE_TITLES[k],
          matches: v.matches,
          files: v.files.size,
          ...(k === 'c2' ? { fileMoves: v.moves, directoryRenames: v.dirs } : {}),
          categories: v.categories,
          distinctTokens: Object.keys(v.tokens).length,
          topTokens: top(v.tokens, 60)
        }
      ])
    ),
    held: Object.fromEntries(
      Object.entries(held)
        .sort((a, b) => b[1].matches - a[1].matches)
        .map(([k, v]) => [
          k,
          {
            matches: v.matches,
            files: v.files.size,
            topTokens: top(v.tokens, 30),
            samples: v.samples
          }
        ])
    ),
    pathCollisions: ctx.pathCollisions,
    directoryRenames: [...ctx.dirMap].filter(
      ([a, b]) => path.posix.basename(a) !== path.posix.basename(b)
    ),
    envNames: [...ctx.envNames].sort(),
    frozenValues: ctx.frozen.length,
    fileCounts
  }
}

const HELD_NOTES = {
  persisted:
    'persisted value (overlaps src/shared/legacy/orca-persisted-names.ts); migrated by M1–M5',
  'persisted-key': 'persisted JSON/settings key used as an identifier; migrated by M-line',
  'property-key':
    'property-position key or member access (object/JSON key, bracket access, type/class/Zod member, destructuring); held out of C4 and C5',
  'string-coupled-key':
    'identifier coupled to an unchanged runtime string key (AppStore hook, lookup/i18n/telemetry key, SQLite JSON path, guest/IPC property); deferred to C4/M5',
  env: 'ORCA_* environment name (loft-env.ts layer); target AGENT_LOFT_*, not in C1–C5',
  'plugin-sdk': 'public plugin SDK name; removed and replaced in M4',
  keep: 'never renamed (pinned helpers, upstream links and runtime names, GNOME Orca, attribution)',
  excluded: 'excluded path',
  native: 'native code (rebuild and process names; separate PR); only @orca/ is renamed there',
  'import-unchanged': 'import whose target does not move (e.g. the frozen file)',
  'bare-identifier':
    'identifier that is exactly orca/orcad (manifest key, record key, plugin global or variable): decide by hand',
  'bare-orca': 'lowercase "orca" as a word (command name? GNOME Orca? product?): decide by hand',
  discriminant: "string 'orca' (actor.kind, provider, source…): mostly persisted, M5 decides",
  collision: 'renamed identifier already exists in the same file: merge by hand',
  'specifier-unresolved': 'module specifier that is not a repo file'
}

function markdown(r, head) {
  const lines = [
    '# Orca → Agent Loft rename report',
    '',
    `Tree: \`${head}\`. Generated by \`node config/scripts/rename/orca-to-loft.mjs report\`. Case-sensitive, word/camel boundary matches; counts are matches (not lines).`,
    '',
    '## Per stage (what `apply --stage` changes)',
    '',
    '| Stage | Matches | Files | Distinct from→to | Categories |',
    '|---|---:|---:|---:|---|'
  ]
  for (const [k, v] of Object.entries(r.stages)) {
    const cats = Object.entries(v.categories)
      .map(([c, n]) => `${c} ${n}`)
      .join(', ')
    const extra = k === 'c2' ? ` (+ ${v.fileMoves} file moves)` : ''
    lines.push(`| ${v.title} | ${v.matches}${extra} | ${v.files} | ${v.distinctTokens} | ${cats} |`)
  }
  lines.push(
    '',
    '## Not renamed by any C stage',
    '',
    '| Category | Matches | Files | Meaning |',
    '|---|---:|---:|---|'
  )
  for (const [k, v] of Object.entries(r.held)) {
    lines.push(`| ${k} | ${v.matches} | ${v.files} | ${HELD_NOTES[k] ?? ''} |`)
  }
  lines.push('', '## Plugin SDK names (M4)', '', '| Old | New |', '|---|---|')
  for (const [a, b] of Object.entries(PLUGIN_SDK_TARGETS)) {
    lines.push(`| \`${a}\` | \`${b}\` |`)
  }
  if (r.pathCollisions.length) {
    lines.push('', '## C2 path collisions (kept old path)', '')
    for (const c of r.pathCollisions) {
      lines.push(`- \`${c.from}\` → \`${c.to}\``)
    }
  }
  lines.push('', '## C2 directory renames', '')
  for (const [a, b] of r.directoryRenames) {
    lines.push(`- \`${a}\` → \`${b}\``)
  }
  for (const v of Object.values(r.stages)) {
    lines.push('', `## ${v.title}: most frequent`, '')
    for (const [t, n] of v.topTokens.slice(0, 30)) {
      lines.push(`- ${n} × \`${t}\``)
    }
  }
  for (const [k, v] of Object.entries(r.held)) {
    lines.push('', `## Held: ${k}`, '', HELD_NOTES[k] ?? '', '')
    for (const [t, n] of v.topTokens.slice(0, 20)) {
      lines.push(`- ${n} × \`${t}\``)
    }
    if (v.samples.length) {
      lines.push('', 'Samples:', '')
      for (const s of v.samples.slice(0, 15)) {
        lines.push(`- \`${s}\``)
      }
    }
  }
  return `${lines.join('\n')}\n`
}

// -----------------------------------------------------------------------------------------------
// Apply

function writeTransform(root, out, stage) {
  const moved = []
  for (const [from, { to, text, read }] of out) {
    const content = text ?? read()
    if (to !== from) {
      mkdirSync(path.dirname(path.join(root, to)), { recursive: true })
      renameSync(path.join(root, from), path.join(root, to))
      moved.push(from, to)
    }
    if (text !== null) {
      writeFileSync(path.join(root, to), content)
    }
  }
  if (stage === 'c2') {
    for (let i = 0; i < moved.length; i += 400) {
      git(root, ['add', '-A', '-f', '--', ...moved.slice(i, i + 400)])
    }
  }
}

function patchFiles(root) {
  const dir = path.join(root, 'packaging/windows')
  return execFileSync('ls', [dir], { encoding: 'utf8' })
    .split('\n')
    .filter((f) => f.endsWith('.patch'))
    .sort()
    .map((f) => path.join(dir, f))
}

function touchedByPatch(text) {
  const files = new Set()
  for (const m of text.matchAll(/^(?:---|\+\+\+) (?:[ab]\/)?(\S+)/gm)) {
    if (m[1] !== '/dev/null') {
      files.add(m[1])
    }
  }
  return files
}

/** Regenerates the Windows patches for `stage`; returns name → new patch text. */
export function regeneratePatches(root, stage, envNames) {
  const patches = patchFiles(root)
  const touched = new Set()
  for (const p of patches) {
    for (const f of touchedByPatch(readFileSync(p, 'utf8'))) {
      touched.add(f)
    }
  }
  const temp = mkdtempSync(path.join(os.tmpdir(), 'orca-to-loft-patches-'))
  const tree = path.join(temp, 'tree')
  const scratch = path.join(temp, 'scratch')
  git(root, ['worktree', 'add', '--detach', tree, 'HEAD'], { stdio: 'pipe' })
  try {
    const snapshot = () => {
      git(tree, ['add', '-A'])
      const files = git(tree, ['ls-files', '-z']).split('\0').filter(Boolean)
      const ctx = loadTree(tree, { files, extraEnvNames: envNames })
      const only = new Set([...touched].filter((f) => ctx.files.has(f)))
      const out = transformTree(ctx, stage, (f) => readFileSync(path.join(tree, f), 'utf8'), only)
      const snap = new Map()
      for (const f of only) {
        const t = out.get(f)
        snap.set(t?.to ?? f, t?.text ?? readFileSync(path.join(tree, f), 'utf8'))
      }
      return snap
    }
    const snaps = [snapshot()]
    for (const p of patches) {
      git(tree, ['apply', '--whitespace=nowarn', p])
      snaps.push(snapshot())
    }
    mkdirSync(scratch)
    git(scratch, ['init', '-q'])
    const result = new Map()
    const write = (snap) => {
      for (const f of git(scratch, ['ls-files', '-z']).split('\0').filter(Boolean)) {
        rmSync(path.join(scratch, f))
      }
      for (const [f, t] of snap) {
        mkdirSync(path.dirname(path.join(scratch, f)), { recursive: true })
        writeFileSync(path.join(scratch, f), t)
      }
      git(scratch, ['add', '-A'])
    }
    write(snaps[0])
    git(scratch, [
      '-c',
      'user.name=x',
      '-c',
      'user.email=x@x',
      'commit',
      '-q',
      '--allow-empty',
      '-m',
      's0'
    ])
    patches.forEach((p, i) => {
      write(snaps[i + 1])
      result.set(p, git(scratch, ['diff', '--cached', '--no-renames', '-U2']))
      git(scratch, [
        '-c',
        'user.name=x',
        '-c',
        'user.email=x@x',
        'commit',
        '-q',
        '--allow-empty',
        '-m',
        `s${i + 1}`
      ])
    })
    return result
  } finally {
    git(root, ['worktree', 'remove', '--force', tree], { stdio: 'pipe' })
    rmSync(temp, { recursive: true, force: true })
  }
}

function checkPatches(root) {
  const patches = patchFiles(root)
  const failed = []
  for (const p of patches) {
    try {
      git(root, ['apply', '--check', p], { stdio: 'pipe' })
    } catch {
      failed.push(path.basename(p))
    }
  }
  try {
    git(root, ['apply', '--check', ...patches], { stdio: 'pipe' })
  } catch {
    failed.push('(series)')
  }
  return failed
}

// -----------------------------------------------------------------------------------------------

function arg(args, name) {
  const i = args.indexOf(name)
  return i === -1 ? null : args[i + 1]
}

export function main(args, root = REPO_ROOT) {
  const mode = args[0] && !args[0].startsWith('--') ? args[0] : 'report'
  const out = arg(args, '--out') ?? path.join(os.tmpdir(), 'orca-to-loft-report')
  const head = git(root, ['rev-parse', '--short', 'HEAD']).trim()
  if (mode === 'report') {
    const ctx = loadTree(root)
    const r = summarize(ctx)
    writeFileSync(`${out}.json`, `${JSON.stringify({ head, ...r }, null, 1)}\n`)
    writeFileSync(`${out}.md`, markdown(r, head))
    for (const [k, v] of Object.entries(r.stages)) {
      console.log(`${k}: ${v.matches} matches in ${v.files} files`)
    }
    console.log(`report: ${out}.md, ${out}.json`)
    return 0
  }
  if (mode === 'apply') {
    const stage = arg(args, '--stage')
    if (!STAGES.includes(stage)) {
      console.error(`--stage must be one of ${STAGES.join(', ')}`)
      return 2
    }
    if (git(root, ['status', '--porcelain', '--untracked-files=no']).trim()) {
      console.error(
        'Commit or stash your changes first: apply needs a clean tree (and HEAD for --patches).'
      )
      return 2
    }
    const ctx = loadTree(root)
    const patches = args.includes('--patches')
      ? regeneratePatches(root, stage, [...ctx.envNames])
      : null
    const result = transformTree(ctx, stage, (f) => readFileSync(path.join(root, f), 'utf8'))
    writeTransform(root, result, stage)
    console.log(
      `${stage}: ${result.size} files changed${stage === 'c2' ? ` (${ctx.pathMap.size} moved)` : ''}`
    )
    if (patches) {
      for (const [p, text] of patches) {
        writeFileSync(p, text)
      }
      const failed = checkPatches(root)
      console.log(
        failed.length
          ? `patches that do not apply: ${failed.join(', ')}`
          : `${patches.size} Windows patches regenerated; all apply`
      )
      if (failed.length) {
        return 1
      }
    }
    return 0
  }
  console.error(
    'usage: orca-to-loft.mjs [report] [--out <prefix>] | apply --stage <c1..c5> [--patches]'
  )
  return 2
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  process.exitCode = main(process.argv.slice(2))
}
