# Legacy migrations (1.8.0)

Code that moves data written by Agent Loft 1.7.x and earlier (as Orca) to the 1.8.0 names: profile
files, `~/.orca` folders, locks, localStorage keys, database columns and values, settings keys,
browser partitions, plugin frame storage and entries in other programs' configs.

- Read the old names from `src/shared/legacy/orca-persisted-names.ts`; never write them inline.
- The Orca → Loft rename script (`config/scripts/rename/orca-to-loft.mjs`) skips this folder, so old
  names here stay as they are.
- Renderer localStorage and sessionStorage keys move in the renderer itself, before any store reads
  them: `src/renderer/src/legacy-migration/` (also skipped by the rename script).

## The startup runner

`runLegacyMigrations` (`migration-runner.ts`) runs an ordered list of steps, each
`{ id: '1.8.0/<name>', run(context) }`, for one folder:

- **Record.** `agent-loft-migrations.json` in that folder lists finished step ids with the time and
  app version. A finished step never runs again. When every step is finished the runner returns
  without taking the lock.
- **Lock.** `agent-loft-migrations.lock` (`migration-lock.ts`) admits one migrator per folder across
  processes. It is created with `O_EXCL`. A lock whose pid is dead on this host, or that is older
  than 5 minutes, is taken over. Waiters give up after 20 s and try again on their next start. The
  record is read again under the lock.
- **Steps** are idempotent and crash-safe (`legacy-moves.ts`):
  - They move to the new name first (a rename) and only then remove the old one.
  - Folders merge entry by entry.
  - A database moves its `-wal`/`-shm`/`-journal` first and its main file last.
  - When both names exist, the old one is kept and logged. It is removed only when its bytes
    match, or when 1.7.1 made it as a copy and the new copy parses.
  - Nothing that could not be moved is deleted.
- **Failures.** A step that throws is logged to `logs/agent-loft-migrations.log` and runs again on
  the next start. A step throws `MigrationBlockingError` only when continuing would corrupt data,
  for example when a database's journal moved but its main file could not. Startup then stops
  with a dialog (desktop) or an error (loftd) that names the log.
- **Live 1.7.x processes.** A step returns `{ status: 'deferred' }` while a 1.7.x process still
  holds the old instance lock (`legacy-holders.ts`). Such a lock record has no `names: '1.8.0'`
  field and its pid is alive. The step runs again on a later start. While a step is deferred, the
  desktop app and loftd keep holding both `orcad.lock` and `agent-loft-daemon.lock`.

## Entry points

`runStartupMigrations` (`startup-migrations.ts`) runs the home steps (folder `~/.agent-loft`), then
the profile steps (the userData folder). Each caller runs it after taking the profile instance
locks and before any store opens, the daemon starts or profile files are read:

| Caller                                          | Where                                                                                                                      |
| ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Desktop app                                     | `src/main/startup/main-process-preflight.ts` (`runDesktopStartupMigrations`)                                               |
| loftd: headless serve, SSH and WSL host servers | `startLoftdWithHost` in `src/main/loftd/host-lifecycle/loftd-lifecycle.ts`                                                 |
| CLI commands that read profile files directly   | `src/cli/runtime/profile/cli-app-environment.ts`, `src/cli/profiles/profile-state-location.ts` (`runCliStartupMigrations`) |

The terminal daemon (`src/main/daemon`) has no call of its own. Only the desktop app and loftd
start it, and both have already migrated by then. The CLI never migrates a profile that a running
app or server owns; that owner migrates it.

Files that live outside the profile (workspace folders, Codex homes on other disks) move the first
time they are read: `adoptWorkspaceEntry`, `adoptLegacyFile` and `adoptCodexHomeBookkeeping`.

## 1.8.0 steps

| Step                            | Moves                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `1.8.0/home-dot-folder`         | `~/.orca/{host-settings, claude-theme-sync.json}` → `~/.agent-loft/` (deferred while a 1.7.x server serves from `~/.orca`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `1.8.0/home-skill-folders`      | `~/.agents/.orca-skill-{digests,backups}` → `.agent-loft-skill-*`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `1.8.0/codex-system-home-files` | Agent Loft bookkeeping in `~/.codex`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `1.8.0/agent-hooks-folder`      | `~/.orca/agent-hooks` → `~/.agent-loft/agent-hooks`, and every hook command in other programs' config that runs a script from it; old Copilot, Grok and Kiro hook files → `agent-loft*` names. Codex hooks re-trust through the new command form instead.                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `1.8.0/profile-files`           | `orca-*.json`/`.db` in userData and `profiles/<id>` → `agent-loft-*`; `orcad-held-fence-tokens.json` → `loftd-held-fence-tokens.json`; the relay and WSL move folders `orcad-migration-{blobs,cutovers,cutovers-wsl,wsl-owed-aborts}` → `loftd-migration-*` (and `.orcad-migration-staging` inside the blobs folder); drops 1.7.1 copies and staged copies                                                                                                                                                                                                                                                                                                                                                     |
| `1.8.0/codex-home-files`        | Bookkeeping in the profile's Codex runtime home and managed account homes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `1.8.0/codex-hooks-backup`      | `codex-real-home-hooks/hooks.json.pre-orca` → `hooks.json.pre-agent-loft`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `1.8.0/databases`               | `orchestration.db` session columns, indexes and addresses (schema v59); `bot-items.sqlite` item actor kind (step 9)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `1.8.0/journal-item-ids`        | `agent-session-domain.db` (schema 3): `orca:` item ids → `loft:` in id columns, at known JSON paths and in compressed client forms; Agent Loft's own frame provider `orca` → `loft`. Message text is never touched. Triggers are set aside while it runs, and the rows they derive are renamed with their items. A chat converted later from an older journal is renamed in its own transaction.                                                                                                                                                                                                                                                                                                               |
| `1.8.0/browser-partitions`      | `persist:orca-<rest>` → `persist:loft-<rest>` in browser JSON metadata, then `Partitions/orca-*` and route cookie snapshots; plugin partitions are marked to be cleared                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `1.8.0/ephemeral-vm-values`     | VM runtime files: `checkoutMode`/`recipeCheckoutMode` `orca-worktree` → `loft-worktree`, server `connectionMode` and connection `type` → `loft-server`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `1.8.0/property-keys`           | Keys 1.8.0 renamed (`LEGACY_PERSISTED_PROPERTY_KEYS`): the environment, sidecar and WSL deployment files (`orcadDeployment`, `orcadMigratedAt`), and `profile-state.db` documents (`sshTargets` `orcadFence`/`orcadProvisioning`, `orcadRetained`, …; the `orcadMigration*` domains are renamed). Split domains (`worktreeMeta`) are rewritten when the profile loads.                                                                                                                                                                                                                                                                                                                                         |
| `1.8.0/workspace-folders`       | Desktop only. Worktrees of tracked local repos under `~/orca/workspaces` → the same relative path under `~/agent-loft/workspaces`, with `git worktree move`; then saved paths in the profile state (rewritten when it loads, from the journal `agent-loft-workspace-moves.json`), `orchestration.db` `worktree_id`, rewind checkpoint `cwd`, terminal history folders and four usage and cleanup files. A workspace that is in use (any process with a file or its folder open under it, a rebase or merge half done, a 1.7.x holder of the profile) is deferred and listed in a notice; a target that exists, a locked worktree, another disk or a missing repository is left and listed. Nothing is deleted. |

Both databases, and the chat journal, also migrate when they are opened, for a file this runner never saw (another
host's, a copy). `agent-identities.db` renames its column on open (its schema v2), and settings
keys and values in `profile-state.db` are renamed when the profile loads, which saves them back.

Not here: the remote and WSL host side (`orcad-*` host files, `~/.orca-remote`, `~/.orca-<key>`,
the remote `~/.orca` data root, `.orca-wsl`, `~/.local/share/orca`, WSL Codex homes, cgroup scope
names) is M2b, below. Each hook installer also renames or cleans its own 1.7.x files (plugins, markers,
config blocks) when it reconciles, so a 1.7.x that reinstalls them is cleaned again on the next start.

Renderer steps (browser storage of the app's own pages, recorded in `loft.migrations.v1` in
localStorage, not in this runner) live in `src/renderer/src/legacy-migration/`:

| Step                         | Moves                                                                                                          |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `1.8.0/browser-storage-keys` | localStorage and sessionStorage `orca.`/`orca:` keys (and four `orca-` keys) → `loft.`/`loft:`/`loft-`         |
| `1.8.0/indexeddb/<name>`     | IndexedDB `orca-native-chat-composer-drafts`, `orca-ai-vault-session-lists`, `orca-web-device-keys` → `loft-*` |

## Read both, write the old name until 1.9.0 (M11b)

After the 1.8.0 crossing commits, a 1.7.x desktop cannot use the host: the activation record is
retired and the notice files make it fail cleanly. It can still use one before any 1.8.0 desktop
connects, while the move waits for open terminals (both desktops share the 1.7.x server), on Windows
hosts (never moved) and after a rejected verification. A rollback, a second computer on one folder
or a terminal daemon that outlives the update can also run 1.7.x beside 1.8.0. So a name a 1.7.x
process reads or removes stays written in its old form, and 1.8.0 reads both:

| Name                                                                                                                            | Handling                                                                                                                                                                                                                                |
| ------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Git refs `refs/orca/checkpoints/…`, subject `orca checkpoint ref=`, trailer `Orca-Checkpoint-Lfs-Filters:`                      | Still written: 1.7.x guards a detached HEAD only against its own prefix, so a new prefix would make it skip the rescue branch, and its restore ignores the new trailer. Reads, sweeps and the guard accept `refs/loft/checkpoints` too. |
| `#orca-journal:` Vault session paths, `orca-paste-…` pasted file names, `orca-ssh-transcript:`                                  | Still written: host scans and attachment names reach 1.7.x desktops.                                                                                                                                                                    |
| `<!-- orca:begin -->` blocks, `.cline/rules/orca.md`, Cursor `orca-standing-instructions-…`, the "Orca writes this file" header | Still written. Loft-named pairs and the last pair of either name collapse into one block on each write and each removal; earlier old-name pairs stay.                                                                                   |
| `refs/orca/{pull,merge-requests,rebase}/…`                                                                                      | Written as `refs/loft/…`: caches refetched on use, and a failed fetch still reuses a 1.7.x head.                                                                                                                                        |
| Managed policy `HKLM\SOFTWARE\Policies\StablyAI\Orca`, `/etc/orca/managed-policy.json`                                          | The new `HKLM\SOFTWARE\Policies\AgentLoft`, `/etc/agent-loft/managed-policy.json` wins; the old one applies while the new one has no policy; an unreadable policy fails closed.                                                         |
| `orcad-artifacts` (slot cache)                                                                                                  | Not moved: a 1.7.x terminal daemon may run from it. New slots go to `loftd-artifacts`; pins and retention look in both; the retention sweep removes the old folder once no daemon record or live server points into it.                 |
| `Resources/orcad-template`                                                                                                      | Rebuilt as `Resources/loftd-template` with the app (a stage re-run starts again from the pinned name).                                                                                                                                  |
| `orca-wayland-clipboard`                                                                                                        | Built as `agent-loft-wayland-clipboard` (Linux packages only).                                                                                                                                                                          |

## Remote and WSL hosts (M2b)

1.8.0 renames the host layout; every computer and remote host updates together. M2b-0 holds the
parts that stay under both names, because a 1.7.x process can still be running beside a 1.8.0 one:

| Name                                               | Handling                                                                                                                                                                                                                                                                                                                                                                                                                      |
| -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `orca-port-scan-<uid>` lock                        | Both names are locked, the old one first (`darwin-port-scan-lock.ts`)                                                                                                                                                                                                                                                                                                                                                         |
| `orcad-secret-store-<tag>.json`                    | Written as `agent-loft-secret-store-`; a 1.7.x file is adopted by copy and kept                                                                                                                                                                                                                                                                                                                                               |
| Daemon scope and slice names, host terminal ledger | Chosen by daemon protocol (`daemon-name-generation.ts`): a 1.7.x terminal daemon (protocol 74 or earlier) kept past an update keeps its names; daemons from protocol 75 (M2b-3) create `loftd-daemon-*`, `loftd-terminal-host-*`, `loftd_ptys_*` slices with `loftd_pty_*`/`loftd_provider_*` scopes, and the `/tmp/.loftd-<uid>` ledger. Both are recognised; the ledger also counts the other name's live shares, read-only |

Activation records stamp Agent Loft's release (`ORCAD_HOST_APP_VERSION`), not the engine version
every build shares, so a 1.7.x desktop that meets a host a later release activated before the
1.8.0 move commits sees it as newer and keeps it. After the commit the 1.7.x record is retired and
the old names are notice files, so it fails cleanly.

M2b-1 moves the remote install root (`~/.orca-remote`) during activation. The first 1.8.0
activation on a 1.7.x host waits until no terminal is open there, verifies the new server on the
old data root (so a rejection restarts 1.7.x on untouched data), commits, and restarts it on the
new root. M2b-2's step `1.8.0/server-data-root` then runs in loftd startup, before the instance lock
(`startLoftdWithHost`, `server-data-root-steps.ts`):

| Old                                                                      | New                                                                     | Afterwards the old name is                                                                          |
| ------------------------------------------------------------------------ | ----------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `~/.orca`, `~/.orca-<key>` (server data roots)                           | `~/.agent-loft`, `~/.agent-loft-<key>`                                  | a notice file; a name both held keeps the 1.7.x copy in `moved-from-1.7/<time>/`                    |
| `~/.orca-remote` (login home), `~/.orca-remote/hosts/<key>/.orca-remote` | archived in the new install root's `moved-from-1.7/install-root-<time>` | a notice file, once its record is retired and no takeover is open (`server-install-root-retire.ts`) |
| `.orca-wsl` in a WSL guest home                                          | `.agent-loft-wsl` (relays are reinstalled there)                        | a notice file; its contents are archived                                                            |

The step refuses (startup fails, nothing moves) while a process still holds the old root (its
`orcad.lock`, the 1.7.1 instance lock or a terminal daemon pid file) or while the 1.7.x record beside
the slot is still live, i.e. before the 1.8.0 commit. A crash part way is finished on the next start.
A machine-key server also moves the login home's `~/.orca`, where every 1.7.x server on a shared
home kept its profile state (sealing key, credentials); `profileStateRoot` maps `~/.agent-loft-<key>`
to `~/.agent-loft`.
A 1.7.x desktop then fails on the notice files before it uploads anything.

Lifecycle records and lines a slot writes (`loftd_managed_stop_*`, `loftd_idle_stop`, lock role
`loftd`, `loft_profile_state_ready`) use the new names; readers accept both. The MCP held-file infix
is `.agent-loft-held-` (1.7.x held files are still put back), and the managed-hook host token adopts
the 1.7.x one. A committed move's snapshot in `loftd-state-snapshots` (a full copy of the 1.7.x data
root, sealed credentials included) is removed once the new server serves and the 1.7.x root has
moved.

M2b-3 moves WSL `~/.local/share/orca` (Codex and Claude account homes, the CLI bridge) to
`~/.local/share/agent-loft` with `1.8.0/wsl-data-dir` (`wsl-data-dir-move.ts`). It needs the guest
and the loaded accounts, so the Windows desktop runs it after startup instead of in this runner, for
each running distro a saved account still points into the old folder, and again every 15 minutes
while one waits:

- It waits while any guest process names the old folder in its environment (`CODEX_HOME`,
  `CLAUDE_CONFIG_DIR`, the Claude profile pointer) or has its cwd or an open file in it.
- The guest renames the folder, or merges it entry by entry into one 1.8.0 already made; what both
  held stays in `agent-loft/moved-from-1.7/<time>/`. The old name becomes a notice file.
- Only then does the desktop rewrite the saved account paths. A rerun after a crash finishes both.
- Until then, new accounts and the CLI bridge use the new folder, and saved accounts keep theirs.

Still under the old names, and why:

| Name                                                | Why it stays                                                                                                                                                                                                                          |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `orcad-stop-receipts`                               | The managed-stop decision is a `link(2)` claim that a stopping server and its stopper race on; a 1.7.x server and a 1.8.0 stopper must claim in one folder, and nothing in the request tells them apart. It moved with the data root. |
| `orca-serve[-<profile>].service`                    | A systemd unit the user registered with `serve service install`; a new name would orphan it (the launchd label `com.stablyai.orca.serve` stays for the same reason).                                                                  |
| Slot entry files and remote binaries (`orcad.js` …) | M2b-3, second change: the daemon protocol bump above must not ship with a runtime launcher or slot layout change (`check:runtime-launcher-protocol-ratchet`).                                                                         |
