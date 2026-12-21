// Confirmed C4 hold-rule pattern table and TSV hold-list reporting for Phase 2.

export const C4_HELD_NOTES = {
  'string-coupled-key':
    'identifier or string coupled to an unchanged runtime string key (AppStore hook, lookup/i18n/telemetry key, SQLite JSON path, guest/IPC property); deferred to C4b/M5',
  'i18n-key': 'i18n translation key (moves atomically with locale JSON keys in C4b)',
  'shell-var': 'lowercase shell variable or function held on both LHS and RHS in C4',
  'url-scheme': 'custom URL scheme or CSP entry held in C4',
  'wire-protocol':
    'cross-process or cross-version CLI flag, HTTP header, bridge sentinel, OSC marker, or wire protocol token',
  'persisted-path':
    'persisted path, git ref, MDM/OS policy, lock/socket/cache, DB/transcript marker, external config, or bundled skill dir',
  'native-packaging':
    'native binary, .node addon, helper app, installer, or orcad distribution artifact (native/ and config/nsis/ excluded)',
  'dual-compat': 'dual-compatibility matcher or alternation matching both old and new names',
  'repo-path-missing': 'string naming a repo or asset path that does not exist after C2',
  'propagated-hold':
    'token (or glob/prefix of a token) held elsewhere in the tree; propagated to keep all occurrences consistent'
}

// Confirmed C4 hold rules with explicit category and rationale for Phase 2 TSV reporting.
export const C4_HOLD_RULES = [
  {
    category: 'string-coupled-key',
    why: 'package.json export condition key held by property-key in C4',
    patterns: [/\borca-source\b/g]
  },
  {
    category: 'url-scheme',
    why: 'custom URL scheme or CSP entry held in C4',
    patterns: [
      /(?<![A-Za-z0-9_-])orca-(?:preview|media|jira-image|plugin-image|connector-avatar|extension-api)(?:\.js\b|:\/\/|:(?!\/)|(?![A-Za-z0-9_-]))/g,
      /(?<![A-Za-z0-9_-])orca:\/\//g
    ]
  },
  {
    category: 'wire-protocol',
    why: 'cross-process or cross-version CLI flag, HTTP header, bridge sentinel, OSC marker, or wire protocol token',
    patterns: [
      /--orcad-[a-z0-9-]+(?:=[a-z0-9-]*)?/g,
      /--orca-(?:internal-child|managed-device|title-bar-overlay|desktop-core-owner(?:=[a-z0-9-]*)?|administrator-status|background-open|browser-client-host-id=?|hidden-window-frame-pump|restart-as-administrator|restart-local-terminals-as-administrator|uninstall-[a-z0-9-]+|window-(?:key|kind|material)=?|wsl-hosts-[a-z0-9-]+)\b/g,
      /--ships-orcad-template\b/g,
      /\bwsl-orcad(?:-liveness)?:/g,
      /\borca-relay:/g,
      /\b[Xx]-[Oo]rca-[A-Za-z0-9-]+\b/g,
      /\bORCA-(?:STDIO-BRIDGE|INCUMBENT-[A-Z0-9-]+|SYSTEM-SSH-[A-Z0-9-]+)\b/g,
      /\borca-stdio-bridge\b/g,
      /777;orca-[a-z0-9-]+:?/g,
      /7503;orca-plan-review;/g,
      /(?<![A-Za-z0-9_-])orca\/(?:launch-note|relayContinuationRetired|relayItemCut)\b/g,
      /(?<![A-Za-z0-9_-])orca:child_status\b/g,
      /\b__(?:orcaReplayNudge|orcaCallerOrcaSessionId|orcaPeerCaller|orcaPluginFrameTransport|orcaDeclarativePost)\b/g,
      /(?:\borca\.)?\binstallOrcaDeclarativeRuntime\b/g,
      /\borcadStdioBridge\b/g,
      /\borca\.(?:declarative\.[a-z]+|pluginSourceMap|testing\.stored|runtime\.installedBunAotPath)\b/g,
      /Symbol\(orca\./g,
      /\borca-design-tokens\b/g,
      /\b__ORCA_[A-Z0-9_]+(?:__)?/g,
      /\borca%3A/gi,
      /@orca-bots\b/g,
      /\bnode-sdk\/orca\b/g,
      /\borca-lark-ws\/\d+(?:\.\d+)*/g,
      /(?<![A-Za-z0-9_-])orca-mention\u200d?:/g,
      /\bdata-orca-mention\b/g,
      /\bdataOrcaMention\b/g,
      /\bapplication\/x-orca-[a-z0-9-]+\b/g,
      /\borca-paste:(?!\/\/)/g,
      /\borca-paste-terminal-text\b/g
    ]
  },
  {
    category: 'persisted-path',
    why: 'persisted path, git ref, MDM/OS policy, lock/socket/cache, DB/transcript marker, external config, or bundled skill dir',
    patterns: [
      /\brefs\/orca\/[a-z0-9/_-]*/g,
      /\brefs\/heads\/orca-env-doctor-push-probe\b/g,
      /\bOrca-Checkpoint-Lfs-Filters:/g,
      /\/etc\/orca\/[A-Za-z0-9_./-]*/g,
      /(?:HKLM\\\\?)?SOFTWARE\\\\?Policies\\\\?StablyAI\\\\?Orca\b/g,
      /\bOrca\.MobilePairing\b/g,
      /\bOrcaUserPathBroadcast\b/g,
      /~\/orca\/workspaces\b/g,
      /\/\.cache\/orca\b/g,
      /(?:^|\/)opt\/[Oo]rca(?![A-Za-z0-9_-])/g,
      /Application Support\/[Oo]rca(?![A-Za-z0-9_-])/g,
      /(?:\.config|\.local\/share)\}?\/[Oo]rca(?![A-Za-z0-9_-])/g,
      /(?<=[A-Za-z0-9_.}$-][\\/]{1,2})[Oo]rca(?![A-Za-z0-9_-])/g,
      /(?<![A-Za-z0-9_-])orca(?=[\\/]{1,2}[A-Za-z0-9_.$-])/g,
      /(?<=[=&+]|%20)orca(?![A-Za-z0-9_-])/g,
      /(?<![A-Za-z0-9_])-orca-(?![A-Za-z0-9_])/g,
      /\borca:(?:msg-|turn-|send[: -]|send-|command-turn|compact-|old\b|x\b)/g,
      /\borca-opencode-(?:status-tui|startup-prompt)\b/g,
      /\borca-team(?:\.[a-z0-9-]+)?\b/g,
      /\blinux-orca-cli-shim\b/g,
      /\borca-(?:launcher\.cfg|local-build\.json|uninstalled|cache|dist-stamp\.json|updater)\b/g,
      /\borca-browser-(?:screenshots|session-cookies-probe)\b/g,
      /(?<![A-Za-z0-9_-])orcad?-browser-(?![A-Za-z0-9])/g,
      /\borcad-secret-store-/g,
      /\borca-secret-slot-/g,
      /\borcad-(?:migration-[a-z0-9-]+|state-snapshots|machine\.arbiter|stop-receipts|host(?:-script-)?)\b/g,
      /\borcad\.trace\.ndjson\b/g,
      /\borca_(?:pty|provider)_[a-z0-9_]*/g,
      /\borca-serve(?:\.service|-[a-z0-9-]*)\b/g,
      /\borca-tc-/g,
      /\borca-(?:port-scan|ssh(?:-upgrade)?|typecheck-lease[a-z0-9-]*|checkout-identity|checkpoint-index(?:es|-)?|checkpoint-lfs-|restore-(?:attrs|ckpt-core-attrs|core-attrs|index)|rewind-backup-|runtime-watcher-[a-z0-9-]*)\b/g,
      /#orca-journal:/g,
      /\borca-paste-[A-Za-z0-9_.-]*/g,
      /\borca-ssh-transcript:/g,
      /\borca-continued(?:-end)?:/g,
      /~orca-oversized~/g,
      /\borca-stop-cut\b/g,
      /(?<![A-Za-z0-9])_orca-global-/g,
      /<!--\s*orca:(?:begin|end)\s*-->/g,
      /<\/?orca_context>/g,
      /\borca(?:\.instructions)?\.md\b/g,
      /\borca-(?:instructions\.mjs|standing-instructions\.mdc|bot-tools\.ts|background-work\.ts|original-worker\.js|content-script-api\.js|appimage-stable-launcher)\b/g,
      /\borca-(?:model(?:-discovery|-settings)?|signin-discovery)\b/g,
      /\b__ORCA_PLUGIN_GENERATION__\b/g,
      /\bdef\s+_post_to_orca\b/g,
      /(?<![A-Za-z0-9_-])orca-(?:emulator(?:-android)?|jira|linear|per-workspace-env|plugin-authoring|plugins|multipass-recipes|github-vscode-theme|vscode-default-themes)(?![A-Za-z0-9_-])/g,
      /\b(?:build:orcad(?::[a-z-]+|-[a-z-]+)?|smoke:orcad-terminal)\b/g,
      /\$\{ORCA_CLI_COMMAND:-orca\}/g,
      /(?:\$\{0%\/\*\}|\$dir|\$bin|\$HOME\/\.orca\/cli\/bin|\$profile\/linux-orca-cli-shim)\/orca(?![A-Za-z0-9_-])/g,
      /\bprojects\/orca(?![\w-])/g
    ]
  },
  {
    category: 'native-packaging',
    why: 'native binary, .node addon, helper app, installer, or orcad distribution artifact (native/ and config/nsis/ excluded)',
    patterns: [
      /\borca-(?:terminal-host|sidecar|provider-exec|agent-hook|administrator-restart|wayland-clipboard)(?:\.exe)?\b/g,
      /(?<![A-Za-z0-9_-])orca-runtime(?:-as-sibling|-prune-|-watcher-[a-z0-9-]*|-(?![a-z]))?(?![A-Za-z0-9_-])/g,
      /\borca_[a-z0-9_]+\.node\b/g,
      /\bbuild\/orca-napi-[A-Za-z0-9_.-]*/g,
      /\bOrca Agents(?:\.app)?\b/g,
      /(?:^|\/)MacOS\/Orca(?![A-Za-z0-9_-])/g,
      /\bOrca_wer\.dll\b/g,
      /\bOrca(?: |%20)Setup\b/g,
      /\borca-installer-hooks\.nsh\b/g,
      /\borcad-\d+\.\d+\.\d+(?:\+[0-9a-zA-Z.-]+)?/g,
      /\borcad(?:\.exe|\.js|-server\.js|-template(?:\.json|\/)?|-artifacts(?:\.ts)?|\/orcad-local-serve-selection-entry(?:\.js)?)\b/g,
      /\borca-(?:windows-setup(?:-[a-z0-9]+)?(?:\.(?:exe(?:\.blockmap)?|\$\{[^}]+\}))?|macos-[a-z0-9]+\.dmg(?:\.blockmap)?|linux(?:-[a-z0-9]+)?\.AppImage)\b/g
    ]
  }
]

const EXACT_C4_HOLD_STRINGS = new Map([
  [
    '/orca',
    {
      category: 'persisted-path',
      why: 'legacy CLI binary path segment held in C4'
    }
  ]
])

const COMPILED_C4_HOLD_RULES = C4_HOLD_RULES.map((rule) => ({
  category: rule.category,
  why: rule.why,
  re: new RegExp(rule.patterns.map((p) => `(?:${p.source})`).join('|'), 'g')
}))

/** Computes `C4_HOLD_RULES` spans for one text segment (only called when `STEM_RE` matched). */
export function computeC4HoldRanges(body, offset = 0) {
  const ranges = []
  for (const rule of COMPILED_C4_HOLD_RULES) {
    rule.re.lastIndex = 0
    for (const m of body.matchAll(rule.re)) {
      ranges.push({
        start: offset + m.index,
        end: offset + m.index + m[0].length,
        category: rule.category,
        why: rule.why
      })
    }
  }
  return ranges
}

export function exactC4HoldFor(body) {
  return EXACT_C4_HOLD_STRINGS.get(body) ?? null
}

// Held categories emitted in the Phase 2 C4 hold-list TSV (excludes C1/C2/C3-only/excluded/property-key noise).
const C4_TSV_CATEGORIES = new Set([
  'persisted',
  'env',
  'shell-var',
  'string-coupled-key',
  'i18n-key',
  'url-scheme',
  'wire-protocol',
  'persisted-path',
  'native-packaging',
  'dual-compat',
  'repo-path-missing',
  'propagated-hold',
  'plugin-sdk',
  'keep',
  'discriminant',
  'bare-orca'
])

function sanitizeTsvField(value) {
  return String(value ?? '')
    .replaceAll('\t', ' ')
    .replaceAll('\r', '\\r')
    .replaceAll('\n', '\\n')
}

function lineNumberAt(text, index) {
  let line = 1
  for (let i = 0; i < index; i++) {
    if (text.charCodeAt(i) === 10) {
      line++
    }
  }
  return line
}

/** Formats the Phase 2 C4 hold-list TSV (`string\tcategory\tfile:line\twhy`). */
export function formatC4HoldsTsv(ctx, analyzed, defaultWhyByCategory = {}) {
  const rows = []
  for (const [file, matches] of analyzed) {
    const text = ctx.texts.get(file)
    if (!text) {
      continue
    }
    for (const m of matches) {
      if (m.stage !== null || !C4_TSV_CATEGORIES.has(m.category) || m.c4Hold === false) {
        continue
      }
      const line = lineNumberAt(text, m.start)
      const str = m.holdString ?? m.from
      const why = m.why ?? defaultWhyByCategory[m.category] ?? ''
      rows.push({
        string: sanitizeTsvField(str),
        category: sanitizeTsvField(m.category),
        location: `${file}:${line}`,
        why: sanitizeTsvField(why)
      })
    }
  }
  rows.sort(
    (a, b) =>
      a.category.localeCompare(b.category) ||
      a.string.localeCompare(b.string) ||
      a.location.localeCompare(b.location)
  )
  const lines = ['string\tcategory\tfile:line\twhy']
  for (const r of rows) {
    lines.push(`${r.string}\t${r.category}\t${r.location}\t${r.why}`)
  }
  return `${lines.join('\n')}\n`
}

/** Collects all held lowercase `orca_*` / `orcad_*` shell variable names with `file:line` samples. */
export function collectHeldShellVars(ctx, analyzed) {
  const byName = new Map()
  for (const [file, matches] of analyzed) {
    const text = ctx.texts.get(file)
    if (!text) {
      continue
    }
    for (const m of matches) {
      if (m.stage !== null || m.category !== 'shell-var') {
        continue
      }
      const name = m.from
      const line = lineNumberAt(text, m.start)
      let entry = byName.get(name)
      if (!entry) {
        entry = { name, count: 0, samples: [] }
        byName.set(name, entry)
      }
      entry.count++
      const loc = `${file}:${line}`
      if (entry.samples.length < 5 && !entry.samples.includes(loc)) {
        entry.samples.push(loc)
      }
    }
  }
  return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name))
}
