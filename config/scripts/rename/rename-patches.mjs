// Windows patch regeneration and verification for orca-to-loft.mjs.
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

function git(root, args, opts = {}) {
  return execFileSync('git', args, { cwd: root, maxBuffer: 1 << 30, encoding: 'utf8', ...opts })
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
export function regenerateWindowsPatches(
  root,
  stage,
  { loadTree, transformTree },
  envNames,
  propertyAllowlist = null,
  extraHeldTokens = null
) {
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
      const ctx = loadTree(tree, {
        files,
        extraEnvNames: envNames,
        propertyAllowlist,
        extraHeldTokens
      })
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

export function checkPatches(root) {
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
