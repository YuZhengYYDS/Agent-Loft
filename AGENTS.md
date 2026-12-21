# This repository

- Source of the Agent Loft desktop app, based on Orca v1.4.312. `packaging/` builds the app ([README](packaging/README.md)); the root build files (`package.json`, `electron.vite.config.ts`, `config/`) are Orca's and still compile it.
- Agent Loft is local-only. Cloud services, pairing, telemetry and mobile features are turned off in this build; never add network calls, uploads or account sign-ins to them.
- Many identifiers still say Orca (`orca` paths and commands, `orcad`, `com.stablyai.orca`). They are a compatibility layer for existing installs; do not rename them in passing. Env names are `AGENT_LOFT_*`; code reads an old `ORCA_*` spelling only through `src/shared/legacy/orca-persisted-names.ts`.
- `src/shared/loft-build.ts` is generated and ignored by git. Run `python3 -B packaging/loft_build.py` once before typechecking, testing or running the app from this checkout.
- `packaging/windows/*.patch` are applied on top of this tree for Windows builds. If you change a file they touch, check that they still apply (`git apply --check`).

# Never steal focus

- Run tests and agent-launched apps with `AGENT_LOFT_BACKGROUND_LAUNCH=1`. Never show, focus or activate windows on the user's desktop; use CDP screenshots of hidden renderers.
- Never launch, replace or quit the user's installed Agent Loft app or touch its profile. Use a dev build, a fixture or an isolated `HOME`/`TMPDIR`.

# Checks

There is no CI for this repository, and this machine is shared with other agents.

- Run only what you touched: `pnpm test <file> --maxWorkers=2` (not raw `vitest`), `pnpm tc:node|tc:web|tc:cli`, `oxlint`/`oxfmt` on your files. Never run the full suite.
- Packaging changes: run the packaging tests listed in [packaging/README.md](packaging/README.md). A change that should not alter the app must leave the production `app.asar` byte-identical to the previous build.
- If a check fails, fix the cause before re-running. If it fails twice, stop and report. Never `--no-verify`.
- **Never run raw `tsc`** (`tsc`, `npx tsc`, `node_modules/.bin/tsc`, `pnpm exec tsc`). Use `pnpm tc:node|tc:web|tc:cli` (or `node config/scripts/typecheck/project-execution/run-typecheck-projects-in-parallel.mjs --project=...` when avoiding `pnpm`), which runs `tsrs` locally and falls back to `bun`.

# Repo Rules

- **Tests are the exception.** Prove a change by running it (app via CDP screenshot, CLI, script), not by committing a test. Commit one only for logic where a silent regression is costly: parsers/codecs/round-trips, security boundaries (escaping, path traversal, auth, crypto), persistence/migrations/data loss, concurrency or state-machine invariants, cross-platform paths. It must call real code with minimal mocks, hardcode its expectations, and fail if the fix is reverted; prefer one invariant over many examples. Never test UI behavior ("button does X"), wiring/IPC glue, mock calls, copy, constants, or timing. Critical user flows belong in the golden E2E journeys (`tests/e2e/golden-journeys`), not unit tests. Delete low-value tests you touch instead of updating them. Perf contracts: `*.performance.test.*` only ([rules](./docs/agents-md-refs/test-antipatterns.md#perf-contracts)); more in [anti-patterns](./docs/agents-md-refs/test-antipatterns.md).

# Renderer store

Use `useAppStoreKey`, `useAppStoreEntry` or `useAppStoreFields` from `@/store/use-app-store-keys` for reactive reads and `appStoreActions` for commands. See [store guidance](src/renderer/src/store/AGENTS.md) when editing a store reader or writer, including in components.

# Design System

All UI work — layout, color, typography, spacing, component selection, UX behavior — must follow [`docs/STYLEGUIDE.md`](./docs/STYLEGUIDE.md). Use the tokens defined in `src/renderer/src/assets/main.css` (the canonical source) and the shadcn primitives in `src/renderer/src/components/ui/`. Don't invent new color values, font sizes, or shadow tiers when a documented one already covers the role.

# Electron UI Validation

- Always run tests and agent-launched apps in the background with `AGENT_LOFT_BACKGROUND_LAUNCH=1`.
- Never steal monitor focus or reveal test windows: no `show()`, `showInactive()`, `bringToFront()`, `app.focus()`, or OS activation. Use CDP screenshots of hidden renderers.
- Keep native-focus and visible-window tests paused on the user's desktop; run them on an isolated display.
- Rebuild modified launch-policy code before running an app (stale build wrappers are not safe).
- Use Playwright CDP for rendered Agent Loft UI checks. Do not use computer-use for Agent Loft UI validation.
- Rendered UI E2E checks need an explicit, reproducible viewport and state.
- Screenshot presentational components without Electron: `pnpm fixtures:shot <id>` ([fixtures](docs/agents-md-refs/component-fixtures.md)).
- Screenshots/GIFs: dev build with seeded data, fixtures or mockups only; never real data.

# Code Style

## Avoid Comments

- Only use when code does not describe
- BE CONCISE. 1 LINE if possible (why not how)

# First Class Citizens

Every change must consider these areas:

1. Cross-Platform Support (macOS first, Windows build in `packaging/windows`; shared code still runs on Linux)
   - Guard platform-specific behavior at runtime; use platform-aware shortcuts, paths, and existing process wrappers. Before changing platform-specific code, processes, shells, shortcuts, paths, or native modules, read [`docs/agents-md-refs/cross-platform-support.md`](./docs/agents-md-refs/cross-platform-support.md).
2. Remote hosts
   - Features should work locally and on remote hosts (SSH, WSL)
3. Folder Workspaces
   - Don't assume every workspace is a git worktree.

# Footguns

## Git / GitHub

If changing code around `git`, `gh`, source-control, or review behavior read [`docs/agents-md-refs/git-workflow.md`](./docs/agents-md-refs/git-workflow.md).
