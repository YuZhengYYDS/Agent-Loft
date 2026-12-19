<div align="center">

# <img src="web/img/loft.svg" width="40" height="40" align="absmiddle" alt=""> Agent Loft

[![MIT License](https://img.shields.io/github/license/YuZhengYYDS/Agent-Loft?style=flat-square&label=License&color=6366f1)](LICENSE) [![Latest release](https://img.shields.io/github/v/release/YuZhengYYDS/Agent-Loft?include_prereleases&style=flat-square&label=Release&color=2563eb)](https://github.com/YuZhengYYDS/Agent-Loft/releases/tag/v1.6.5) [![Build and test status on main](https://img.shields.io/github/actions/workflow/status/YuZhengYYDS/Agent-Loft/verify.yml?branch=main&style=flat-square&label=CI)](https://github.com/YuZhengYYDS/Agent-Loft/actions/workflows/verify.yml) [![macOS arm64 and Windows x64](https://img.shields.io/badge/Platform-macOS%20arm64%20%7C%20Windows%20x64-64748b?style=flat-square)](#downloads)

[简体中文](README.md)　·　**English (EN)**

**A local-first multi-agent developer workbench for macOS and Windows**

Manage projects and Git worktrees, run agent chats and integrated terminals, review Git diffs, track items, and collaborate across bot groups and the pixel office in one window.

[📦 Download v1.6.5](#downloads)　 [🆕 What's New in v1.6.5](#whats-new-165)　 [✨ Features](#features)　 [🔐 Permissions & Computer Use](#permissions)　 [💻 CLI](#cli)　 [🛠️ Build locally](studio/README.md#english)

</div>

![Agent Loft desktop workbench with the pixel office](studio/preview/workbench.png)

<a id="downloads"></a>

## 📦 Downloads

[**Release v1.6.5**](https://github.com/YuZhengYYDS/Agent-Loft/releases/tag/v1.6.5) · December 19, 2026 · [SHA256SUMS.txt checksums](https://github.com/YuZhengYYDS/Agent-Loft/releases/download/v1.6.5/SHA256SUMS.txt) · [All releases](https://github.com/YuZhengYYDS/Agent-Loft/releases)

| System | Processor | Package | Checksum |
| --- | --- | --- | --- |
| 🍎 macOS 13.4+ | Apple Silicon (arm64) | [Agent-Loft-1.6.5-macOS-arm64.zip](https://github.com/YuZhengYYDS/Agent-Loft/releases/download/v1.6.5/Agent-Loft-1.6.5-macOS-arm64.zip) | [SHA256SUMS.txt](https://github.com/YuZhengYYDS/Agent-Loft/releases/download/v1.6.5/SHA256SUMS.txt) |

**Windows x64** · [Build and verify the portable desktop ZIP](studio/WINDOWS.md#english). The linked v1.6.4 Release contains the macOS build. Extract the entire Windows ZIP and launch `Agent Loft\Agent Loft.exe`. The Windows build is unsigned.

> Looking for the legacy browser dashboard? See [v1.5.0](https://github.com/YuZhengYYDS/Agent-Loft/releases/tag/v1.5.0).

<a id="first-launch"></a>

## 🚀 First Launch and Verification on macOS

Agent Loft v1.6.5 is locally ad-hoc signed and is not notarized by Apple. Follow these steps on first launch:

1. **Verify the official source and SHA-256 checksum first**: Confirm the archive came from the official GitHub Release above, download [`SHA256SUMS.txt`](https://github.com/YuZhengYYDS/Agent-Loft/releases/download/v1.6.5/SHA256SUMS.txt), and verify the archive checksum before opening it:
   ```bash
   shasum -a 256 Agent-Loft-1.6.5-macOS-arm64.zip
   ```
2. **Unzip and move to Applications**: Once the checksum matches `SHA256SUMS.txt`, extract the archive and move `Agent Loft.app` to `/Applications` (avoid cloud-synced folders so Finder extended attributes do not interfere with signature verification).
3. **Open via macOS Privacy & Security**: Right-click `Agent Loft.app` → **Open**. If macOS still warns that the developer cannot be verified, open **System Settings → Privacy & Security** and click **Open Anyway**.

<a id="whats-new-165"></a>

## 🆕 What's New & Compatibility in v1.6.5

Agent Loft v1.6.5 transitions to `agent-loft` naming across CLI, skills, configs, and runtime markers with a **one-release compatibility window** (legacy aliases and names are scheduled for removal in **v1.7.0**), alongside hazard fixes and UI/locale copy cleanup:

### Naming & v1.6.5 Compatibility Summary

| Surface | v1.6.5 Primary Name | v1.6.5 Compatibility (legacy aliases removed in v1.7.0) |
| --- | --- | --- |
| **Primary CLI** | `agent-loft` | The app bundle keeps the `bin/orca` symlink alias in v1.6.5 (bare `orca` works in a regular terminal only if that alias is on `PATH`; scheduled for removal in v1.7.0); bot/worker launch templates use `"${AGENT_LOFT_CLI_COMMAND:-agent-loft}"` while still exporting/parsing `ORCA_CLI_COMMAND`. |
| **8 Built-in Skills** | `agent-loft-cli`, `agent-loft-computer-use`, `agent-loft-emulator`, `agent-loft-emulator-android`, `agent-loft-jira`, `agent-loft-linear`, `agent-loft-per-workspace-env`, `agent-loft-plugin-authoring` | Legacy `orca-*` forwarding stubs remain callable in v1.6.5 and are scheduled for removal in v1.7.0. |
| **Inline Chat Visuals** | Plugin `agent-loft-native-chat`, skill `agent-loft-chat-visuals`, directive `::agent-loft-visual` | Legacy `orca-chat-visuals` forwarding stub and `::orca-visual` rendering remain supported in v1.6.5. |
| **Repo Config & Plugin Manifest** | `agent-loft.yaml`, `agent-loft-plugin.json` | Falls back to `orca.yaml` / `orca-plugin.json` when the new file is absent; if both exist, only the new file is used and a one-time warning is logged. |
| **Deep Links & Env Vars** | `agent-loft://`, `AGENT_LOFT_*` | Legacy `orca://` remains supported; environment variables read `AGENT_LOFT_*` first (including explicit empty values) before falling back to `ORCA_*`. |
| **Context & Session Markers** | `[Agent Loft: …]`, `<agent_loft_context>`, `agent-loft:items`, `agent_loft_session_id:` | Dual-reads/parses legacy `[Orca: …]`, `<orca_context>`, `orca:items`, and `orca_session_id:` without migrating existing databases. |

### Default Workspace & Project Directories

- **New default & suggested paths**: New workspaces default to **`~/agent-loft/workspaces`**. New projects are suggested under **`~/agent-loft/projects`** unless a custom absolute workspace directory is configured, in which case that directory is suggested.
- **Existing workspaces are NOT moved**: Upgrading leaves existing workspaces, files, and registered paths intact. If your saved setting previously held the exact old default (`~/orca/workspaces`), upgrading updates the default destination for *new* workspaces to `~/agent-loft/workspaces` without touching existing ones.

### v1.6.5 Hazard Fixes & Copy Cleanup

- **Transcript, helper identity, policy, and desktop-only fixes**:
  - Antigravity transcript parsing and folding handle both `[Agent Loft: …]` and `[Orca: …]`.
  - The macOS notification authorization status probe (`orca-notification-status`) is rebuilt and signed under the Agent Loft bundle identity.
  - Removed the `/Applications/Orca.app` standalone browser fallback on macOS.
  - Enterprise managed preferences prefer the Agent Loft bundle ID (`com.yuzheng.agentloft.studio`) with fallback to legacy `com.stablyai.orca`, and macOS key-repeat preferences (`ApplePressAndHoldEnabled`) target the Agent Loft bundle ID.
  - Removed mobile pairing CLI flags and subcommands (`pair --mobile`, `serve --mobile-pairing`, `pair mobile`) while keeping desktop-to-desktop pairing (use `agent-loft pair` with a running desktop app or server to generate an access link; use `agent-loft serve` only for a headless server).
  - Filtered out 8 cloud-only Slack/Webhook bot templates (retaining 16 local templates) and replaced cloud event suggestions with local schedules or on-demand chat triggers.
- **Locale, error, and CLI text cleanup**:
  - Cleaned all 11 locale catalogs (values only, no key renames) and synced inline fallbacks to use `agent-loft` CLI commands, updated CLI registration prompts (noting the legacy `orca` alias), aligned archive-hook warning wording (`agent-loft.yaml`), and neutralized retired Mobile/Relay/Account dead locale entries while keeping live desktop pairing copy (`agent-loft pair`).
  - Updated non-i18n error messages across main/CLI/preload/shared layers, inline visual skill prose, and bot CLI help directory text, and tightened `studio/tools/check_orca_residue.py` checks.
- **Cloud leftover cleanup**:
  - Bot chats with older rules receive a one-time identity clarification on their next rules update, stating that they run in Agent Loft and that Orca is its former name.
  - Telemetry is disabled in this release: packaged builds do not generate diagnostic bundles and cannot upload or remotely delete them; buttons such as "Send to support" in Settings are hidden, the Privacy page shows diagnostics as disabled, and regular local logs are kept as usual.
  - Skill references for disabled cloud features (such as Slack cards) are no longer served.
  - Unused cloud skill-sharing code has been removed.

<a id="features"></a>

## ✨ Features

- **📁 Projects & Workspaces (Git Worktrees)**　Add local folders or Git repositories and spin up isolated Git worktrees so parallel tasks never collide in one checkout.
- **💬 Agent Chat & Integrated Terminals**　Start native agent chats or integrated terminals directly inside each workspace using the local CLI tools you already sign in to.
- **🏢 Pixel Office**　Click **Pixel office** in the top-left title bar (in compact or icon-only mode it appears as the Agent Loft icon with tooltip `Agent Loft · Pixel office`; right-click to toggle between **Show office icon only** and **Show office label**) to view live workbench session status across Codex, Antigravity, and Claude Code desks, start a new chat or terminal, or jump straight back into an existing workspace.
- **🔍 Git Diffs & Source Control**　In Git workspaces, press `Ctrl+Shift+G` on Windows or `⌘⇧G` on macOS or click **Source Control** in the right sidebar to inspect file diffs, staged changes, and commit history in the same window without switching tools.
- **🤖 Bots & Group Chats**　Create local bots with distinct names and configured models, organize them into bot groups, and let bots mention one another with `@name` to hand off the next reply.
- **📋 Items**　Track work items inside the workbench alongside linked worktrees, chats, and bot runs.
- **🎨 Studio Loft Visual Style**　Ships with built-in **Studio Loft Light** and **Studio Loft Dark** themes, plus local theme, language-pack, and sidebar panel plugin support.

<div align="center">
<table>
<tr>
  <td align="center" width="240">
    <a href="https://developers.openai.com/codex/cli/"><img src="web/img/codex.svg" width="48" height="48" alt=""><br><strong>Codex</strong></a><br>
    <code>codex</code><br>Chat, terminal, and desk workflow
  </td>
  <td align="center" width="240">
    <a href="https://antigravity.google/docs/cli/headless/"><img src="web/img/agy.svg" width="48" height="48" alt=""><br><strong>Antigravity</strong></a><br>
    <code>agy</code><br>Multi-step analysis and execution
  </td>
  <td align="center" width="240">
    <a href="https://code.claude.com/docs/en/cli-reference"><img src="web/img/claude.svg" width="48" height="48" alt=""><br><strong>Claude Code</strong></a><br>
    <code>claude</code><br>Code editing and review
  </td>
</tr>
</table>
</div>

### 🧭 Getting Started

1. **Add a project and workspace**: Open Agent Loft, add a local folder or Git repository, and create workspaces (worktrees) for parallel tasks.
2. **Start a chat or terminal**: Launch an agent chat or integrated terminal inside a workspace, or click **Pixel office** in the top-left title bar (or the Agent Loft icon in icon-only mode) to jump in from an agent desk.
3. **Review and track**: In a Git workspace, press `Ctrl+Shift+G` on Windows or `⌘⇧G` on macOS to open **Source Control** in the right sidebar and inspect Git diffs, track follow-ups in **Items**, or set up a **Bots** group for multi-agent discussions.

<details>
<summary>🤖 How to set up a Bots group discussion</summary>

1. Under **Bots** in the sidebar, create at least two local bots with distinct names, configured models, and working sign-in.
2. Click **Bots → + → New group**, select the members, and create the group.
3. Use `@name` to address one member first or `@everyone` to ask all members. When a bot mentions another member in its reply, that member can respond next.

</details>

<a id="permissions"></a>

## 🔐 Permissions and Computer Use

On Windows, see [profile storage and Windows-specific notes](studio/WINDOWS.md#english). The OS permission and keychain steps below apply to macOS.

Check the permissions needed for your task in **System Settings → Privacy & Security**. Use `--no-screenshot` for accessibility-only inspection without Screen Recording.

| macOS Permission | App in System Settings | Purpose |
| --- | --- | --- |
| **Accessibility** | **`Agent Loft Computer Use`** | Allows window interaction and mouse/keyboard control |
| **Screen & System Audio Recording** | **`Agent Loft`** | Allows screen capture so agents can inspect the current UI state |

> [!IMPORTANT]
> - **Distinguish permission grants from internal helper errors**: For `computer-use agent peer is not authorized` or token errors, check the running version, app path and helper process. These errors do not establish a missing macOS grant.
> - **Screen & System Audio Recording may need a new grant after upgrades**: Screen & System Audio Recording is tied to the ad hoc signature of `Agent Loft`, so it may need to be granted again after an update (macOS checks `Agent Loft` for screenshots, not the Computer Use helper). Accessibility belongs to the pinned 1.6.1 helper `Agent Loft Computer Use` and normally carries over, subject to actual macOS system permission grants. After replacing the app during an upgrade, fully quit with `⌘Q` and open the new version manually from Finder instead of using an in-app restart or letting the old version relaunch automatically (otherwise macOS may still check permissions against the replaced app bundle).
> - **Avoid resetting TCC entries repeatedly**: Do not routinely reset or delete macOS TCC / system privacy permissions while troubleshooting; reset once only in the Screen & System Audio Recording case below.
> - **Known background-text cursor limitation**: A single click in background text may not reliably move the text cursor; to replace a whole word, double-click to select it and confirm first.

<details>
<summary>🖥️ Screen & System Audio Recording stays on but screenshots fail after an upgrade</summary>

These steps were verified on the maintainer's Mac:

1. Quit Agent Loft and run this in Terminal (no sudo; it only clears the Screen & System Audio Recording choice for `Agent Loft`):
   ```bash
   /usr/bin/tccutil reset ScreenCapture com.yuzheng.agentloft.studio
   ```
2. Open **System Settings → Privacy & Security → Screen & System Audio Recording** and click **+** to add `Agent Loft.app` again.
3. Reopen Agent Loft.

</details>

### 🔑 Local Credential Key and Keychain

Since v1.6.3, Agent Loft encrypts its own new credentials locally; macOS may still request access to the old "Agent Loft Safe Storage" keychain item during initial migration of legacy credentials or an explicit retry.

- **Local key**: Each data folder gets a random 256-bit key, by default at `~/Library/Application Support/Agent Loft/.loft-vault/key` (folder mode 700, file mode 600). Values are encrypted with AES-256-GCM.
- **Readable by the same user**: Other processes running as the same user can read the key.
- **Back it up together**: Back up the `.loft-vault` key together with the data. If the key is missing, restore the matching key backup before retrying; simply re-entering credentials cannot decrypt the original encrypted data.
- **Rollback limit**: Rolling back to v1.6.2 cannot read credentials saved by v1.6.3 or later. Do not delete the old "Agent Loft Safe Storage" keychain item.
- **Usage meters (macOS)**: Claude usage lookup skips the Claude macOS keychain, but when OAuth usage lookup is enabled and usable file credentials are available it can still fetch usage automatically or manually; Cursor can reuse existing auth cache or file credentials, and Antigravity can use file credentials where applicable; when extra keychain authorization is needed, refresh Cursor usage or read the current Antigravity account manually. These manual-access usage notices (along with update notices) now support Simplified Chinese, Traditional Chinese, and English.

<details>
<summary>⬆️ Upgrading from an older version with stored credentials</summary>

1. On the first launch, the app reads the old keychain item once (read-only), re-encrypts the credentials and keeps backups of the original files. macOS may ask for keychain access once.
2. If access is denied or migration fails, the original data stays untouched and changes in the temporary session are not merged back into the original profile. On the packaged default profile, the main window shows a fixed Simplified Chinese notice with **「重试迁移」** (retry migration) and **「退出」** (exit) buttons (if the key is missing, restore the original backup first). Clicking **「重试迁移」** quits and relaunches to retry migration; as a command-line fallback, you can also run:
   ```bash
   open -a "/Applications/Agent Loft.app" --args --retry-loft-credentials
   ```
3. Fresh installs and routine upgrades after migration do not require the old "Agent Loft Safe Storage" keychain item; third-party account or tool authorizations are separate.

</details>

<a id="cli"></a>

## 💻 Command-Line Interface (`agent-loft`)

The desktop app bundles `agent-loft` as its primary CLI and keeps `bin/orca` inside the app bundle for compatibility (bare `orca` works in a regular terminal only if that alias is on `PATH`; scheduled for removal in v1.7.0). Install `agent-loft` onto your `PATH` from Agent Loft **Settings**, or invoke the bundled launcher directly:

```powershell
# Windows x64
.\resources\bin\agent-loft.exe --version
```

```bash
"/Applications/Agent Loft.app/Contents/Resources/bin/agent-loft" --version
```

Once `agent-loft` is on your `PATH`, common commands include:

```bash
agent-loft --version
agent-loft --help
agent-loft open .
agent-loft skills get agent-loft-cli
```

<details>
<summary>📋 More agent-loft CLI usage and compatibility notes</summary>

- Run `agent-loft <subcommand> --help` to inspect options for workspaces (`worktree`), terminals (`terminal`), bots (`bot`), automations (`automations`), skills (`skills`), and local plugins (`plugin`).
- Use `agent-loft pair` with a running desktop instance (or server) to generate a desktop-to-desktop access link; use `agent-loft serve` only when you need a headless server (mobile pairing options have been removed). Unless bound to a fixed address, first network pairing can expand listening beyond loopback; share the access link only with trusted devices.
- During the v1.6.5 compatibility window, the bundle keeps `bin/orca` (bare `orca` works in a regular terminal only if that alias is on `PATH`) and legacy `orca-*` skill names (such as `orca-cli`, `orca-chat-visuals`, and the other 7 `orca-*` skills) continue to work, scheduled for removal in **v1.7.0**; migrate scripts and prompts to `agent-loft` and `agent-loft-*`.
- The CLI talks directly to your local Agent Loft desktop workbench with no cloud account or relay service required.

</details>

<a id="privacy"></a>

## 🛡️ Local-First Privacy and Data

- **Local-only desktop app**: Agent Loft v1.6.5 runs locally on your computer with no cloud account, no telemetry, no remote relay, and no mobile sync.
- **Network boundary for update checks**: On the default profile, Windows x64 builds query the public GitHub Releases list on request. Packaged macOS builds also check periodically (see "Update Checks and Manual Updates" below); the request carries no token, cookie, or user information, though GitHub can see your network IP.
- **Local profile storage**: Workbench settings and local state live in `%APPDATA%\Agent Loft` on Windows and `~/Library/Application Support/Agent Loft/` on macOS.
- **Agent credentials and boundaries**: Each CLI tool uses your own local sign-in, permissions, and model quota, and may send prompts and relevant project files to its model provider. Review sensitive content before sharing it in a session.

### 🔄 Update Checks and Manual Updates

- **Notice only, no auto-install**: Agent Loft never downloads, installs, or restarts for updates automatically; downloading and installing new versions remains manual.
- **Check schedule and manual entry points**: Packaged macOS desktop builds on the default profile automatically check the GitHub Releases list (including prereleases, ignoring drafts) at most once a day (every 24 hours). You can also check manually from **Agent Loft → Check for Updates...**, sidebar **Help → Check for Updates**, or **Settings → Agent Loft Updates → Check for updates** (subject to a short cooldown).
- **Notice and browser behavior**: When a newer version is found within the checked pages, a notice appears in the sidebar and in **Settings → Agent Loft Updates**; the sidebar notice can be dismissed per version ("Dismiss this version"), and clicking the notice is the only action that opens that release's fixed GitHub Release page in your browser.
- **Silent failure and pagination limits**: Network failures, timeouts (10 s), or release lists exceeding the check limits (up to 5 pages of 30 entries, 4 MiB total) fail silently without error banners, so a newer release is not guaranteed to be detected on every check.

<a id="build"></a>

## 🛠️ Local Build and Testing

See the [Windows x64 build guide](studio/WINDOWS.md#english). For full macOS local build steps, patch pipeline details, and prerequisites, see [studio/README.md](studio/README.md#english).

<details>
<summary>🔧 Common build and verification commands</summary>

```bash
# Build the macOS desktop app locally (requires macOS 13.4+ Apple Silicon, Xcode CLI Tools, Python 3.9+, Node.js 24, pnpm 12.18.0, Git, curl, tar)
# Set HELPERS to an extracted Agent Loft.app from a published v1.6.1–v1.6.4 release archive (verified 1.6.1 helpers). See studio/README.md for offline builds.
python3 -B studio/build.py --helper-source "$HELPERS" --output "$PWD/dist/Agent Loft.app"
codesign --verify --strict --deep "$PWD/dist/Agent Loft.app"

# Run repository tests
python3 -B -m unittest discover -s tests
python3 -B -m unittest discover -s studio/tools -p 'test_*.py'
node --test tests/test_ui.js
```

</details>

## 📄 License

Agent Loft is an independent open-source project released under the [MIT License](LICENSE). The desktop workbench is based on Orca (MIT, © Lovecast Inc.); see [studio/ORCA-LICENSE](studio/ORCA-LICENSE). Third-party notices are available in [licenses](licenses/).
