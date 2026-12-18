<div align="center">

# <img src="web/img/loft.svg" width="40" height="40" align="absmiddle" alt=""> Agent Loft

[![MIT License](https://img.shields.io/github/license/YuZhengYYDS/Agent-Loft?style=flat-square&label=License&color=6366f1)](LICENSE) [![Latest release](https://img.shields.io/github/v/release/YuZhengYYDS/Agent-Loft?include_prereleases&style=flat-square&label=Release&color=2563eb)](https://github.com/YuZhengYYDS/Agent-Loft/releases/tag/v1.6.3) [![Build and test status on main](https://img.shields.io/github/actions/workflow/status/YuZhengYYDS/Agent-Loft/verify.yml?branch=main&style=flat-square&label=CI)](https://github.com/YuZhengYYDS/Agent-Loft/actions/workflows/verify.yml) [![macOS Apple Silicon only](https://img.shields.io/badge/Platform-macOS%20Apple%20Silicon-64748b?style=flat-square)](#downloads)

[简体中文](README.md)　·　**English (EN)**

**A local-first multi-agent developer workbench for macOS**

Manage projects and Git worktrees, run agent chats and integrated terminals, review Git diffs, track items, and collaborate across bot groups and the pixel office in one window.

[📦 Download v1.6.3](#downloads)　 [✨ Features](#features)　 [🔐 Permissions & Computer Use](#permissions)　 [💻 CLI](#cli)　 [🛠️ Build locally](studio/README.md#english)

</div>

![Agent Loft desktop workbench with the pixel office](studio/preview/workbench.png)

<a id="downloads"></a>

## 📦 Downloads

[**Release v1.6.3**](https://github.com/YuZhengYYDS/Agent-Loft/releases/tag/v1.6.3) · December 18, 2026 · [SHA256SUMS.txt checksums](https://github.com/YuZhengYYDS/Agent-Loft/releases/download/v1.6.3/SHA256SUMS.txt) · [All releases](https://github.com/YuZhengYYDS/Agent-Loft/releases)

| System | Processor | Package | Checksum |
| --- | --- | --- | --- |
| 🍎 macOS 13.4+ | Apple Silicon (arm64) | [Agent-Loft-1.6.3-macOS-arm64.zip](https://github.com/YuZhengYYDS/Agent-Loft/releases/download/v1.6.3/Agent-Loft-1.6.3-macOS-arm64.zip) | [SHA256SUMS.txt](https://github.com/YuZhengYYDS/Agent-Loft/releases/download/v1.6.3/SHA256SUMS.txt) |

**macOS Apple Silicon (arm64) desktop only** — there is no mobile app, no Windows build, and no Intel Mac build.

> Looking for the legacy release (including Windows)? See [v1.5.0](https://github.com/YuZhengYYDS/Agent-Loft/releases/tag/v1.5.0).

<a id="first-launch"></a>

## 🚀 First Launch and Verification

Agent Loft v1.6.3 is locally ad-hoc signed and is not notarized by Apple. Follow these steps on first launch:

1. **Verify the official source and SHA-256 checksum first**: Confirm the archive came from the official GitHub Release above, download [`SHA256SUMS.txt`](https://github.com/YuZhengYYDS/Agent-Loft/releases/download/v1.6.3/SHA256SUMS.txt), and verify the archive checksum before opening it:
   ```bash
   shasum -a 256 Agent-Loft-1.6.3-macOS-arm64.zip
   ```
2. **Unzip and move to Applications**: Once the checksum matches `SHA256SUMS.txt`, extract the archive and move `Agent Loft.app` to `/Applications` (avoid cloud-synced folders so Finder extended attributes do not interfere with signature verification).
3. **Open via macOS Privacy & Security**: Right-click `Agent Loft.app` → **Open**. If macOS still warns that the developer cannot be verified, open **System Settings → Privacy & Security** and click **Open Anyway**.

<a id="features"></a>

## ✨ Features

- **📁 Projects & Workspaces (Git Worktrees)**　Add local folders or Git repositories and spin up isolated Git worktrees so parallel tasks never collide in one checkout.
- **💬 Agent Chat & Integrated Terminals**　Start native agent chats or integrated terminals directly inside each workspace using the local CLI tools you already sign in to.
- **🏢 Pixel Office**　Click **Pixel office** in the top-left title bar (in compact or icon-only mode it appears as the Agent Loft icon with tooltip `Agent Loft · Pixel office`; right-click to toggle between **Show office icon only** and **Show office label**) to view live workbench session status across Codex, Antigravity, and Claude Code desks, start a new chat or terminal, or jump straight back into an existing workspace.
- **🔍 Git Diffs & Source Control**　In Git workspaces, press `⌘⇧G` or click **Source Control** in the right sidebar to inspect file diffs, staged changes, and commit history in the same window without switching tools.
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
3. **Review and track**: In a Git workspace, press `⌘⇧G` to open **Source Control** in the right sidebar and inspect Git diffs, track follow-ups in **Items**, or set up a **Bots** group for multi-agent discussions.

<details>
<summary>🤖 How to set up a Bots group discussion</summary>

1. Under **Bots** in the sidebar, create at least two local bots with distinct names, configured models, and working sign-in.
2. Click **Bots → + → New group**, select the members, and create the group.
3. Use `@name` to address one member first or `@everyone` to ask all members. When a bot mentions another member in its reply, that member can respond next.

</details>

<a id="permissions"></a>

## 🔐 Permissions and Computer Use

Check the permissions needed for your task in **System Settings → Privacy & Security**. Use `--no-screenshot` for accessibility-only inspection without Screen Recording.

| macOS Permission | Purpose |
| --- | --- |
| **Accessibility** | Allows window interaction and mouse/keyboard control |
| **Screen & System Audio Recording** | Allows screen capture so agents can inspect the current UI state |

> [!IMPORTANT]
> - **Distinguish permission grants from internal helper errors**: For `computer-use agent peer is not authorized` or token errors, check the running version, app path and helper process. These errors do not establish a missing macOS grant.
> - **Screen Recording may need a new grant after upgrades**: Screen Recording is tied to the main app's ad hoc signature, so it may need to be granted again after an update. macOS checks the main app for screenshots, not the Computer Use helper. Accessibility belongs to the Computer Use helper (still 1.6.1) and carries over.
> - **Avoid resetting TCC entries repeatedly**: Do not routinely reset or delete macOS TCC / system privacy permissions while troubleshooting; reset once only in the Screen Recording case below.

<details>
<summary>🖥️ Screen Recording stays on but screenshots fail after an upgrade</summary>

These steps were verified on the maintainer's Mac:

1. Quit Agent Loft and run this in Terminal (no sudo; it only clears the main app's Screen Recording choice):
   ```bash
   /usr/bin/tccutil reset ScreenCapture com.yuzheng.agentloft.studio
   ```
2. Open **System Settings → Privacy & Security → Screen & System Audio Recording** and click **+** to add `Agent Loft.app` again.
3. Reopen Agent Loft.

</details>

### 🔑 Local Credential Key and Keychain

Starting with v1.6.3, Agent Loft no longer uses the macOS keychain for its own secrets. Launching and updating no longer ask for "Agent Loft Safe Storage".

- **Local key**: Each data folder gets a random 256-bit key, by default at `~/Library/Application Support/Agent Loft/.loft-vault/key` (folder mode 700, file mode 600). Values are encrypted with AES-256-GCM.
- **Readable by the same user**: Other processes running as the same user can read the key.
- **Back it up together**: Back up the `.loft-vault` key together with the data. Losing the key means re-entering stored credentials.
- **Rollback limit**: Rolling back to v1.6.2 cannot read credentials saved by v1.6.3. Do not delete the old "Agent Loft Safe Storage" keychain item.
- **Usage meters (macOS)**: Claude usage is no longer read. Cursor and Antigravity usage needs a manual refresh or read, so no background keychain prompts appear.

<details>
<summary>⬆️ Upgrading from an older version with stored credentials</summary>

1. On the first launch, the app reads the old keychain item once (read-only), re-encrypts the credentials and keeps backups of the original files. macOS may ask for keychain access once.
2. If that is denied or fails, the original data is left untouched and the app opens a temporary session that shows a Chinese notice. Quit, then relaunch with `--retry-loft-credentials` to retry:
   ```bash
   open -a "/Applications/Agent Loft.app" --args --retry-loft-credentials
   ```
3. Fresh installs and later upgrades do not touch the keychain.

</details>

<a id="cli"></a>

## 💻 Command-Line Interface (`agent-loft`)

The desktop app bundles the `agent-loft` CLI. Install it onto your `PATH` from Agent Loft **Settings**, or invoke the bundled launcher directly:

```bash
"/Applications/Agent Loft.app/Contents/Resources/bin/agent-loft" --version
```

Once `agent-loft` is on your `PATH`, common commands include:

```bash
agent-loft --version
agent-loft --help
agent-loft open .
```

<details>
<summary>📋 More agent-loft CLI usage</summary>

- Run `agent-loft <subcommand> --help` to inspect options for workspaces (`worktree`), terminals (`terminal`), bots (`bot`), automations (`automations`), and local plugins (`plugin`).
- The CLI talks directly to your local Agent Loft desktop workbench with no cloud account or relay service required.

</details>

<a id="privacy"></a>

## 🛡️ Local-First Privacy and Data

- **Local-only desktop app**: Agent Loft v1.6.3 runs locally on your Mac with no cloud account, no telemetry, no remote relay, and no mobile sync.
- **Local profile storage**: Workbench settings and local state live in `~/Library/Application Support/Agent Loft/`.
- **Agent credentials and boundaries**: Each CLI tool uses your own local sign-in, permissions, and model quota, and may send prompts and relevant project files to its model provider. Review sensitive content before sharing it in a session.

<a id="build"></a>

## 🛠️ Local Build and Testing

For full macOS local build steps, patch pipeline details, and prerequisites, see [studio/README.md](studio/README.md#english).

<details>
<summary>🔧 Common build and verification commands</summary>

```bash
# Build the macOS desktop app locally (requires macOS 13.4+ Apple Silicon, Xcode CLI Tools, Python 3.9+, Node.js 24, pnpm 12.18.0, Git, curl, tar)
# Set HELPERS to a verified 1.6.1 production Agent Loft.app. See studio/README.md for offline builds.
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
