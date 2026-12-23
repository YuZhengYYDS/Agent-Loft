<p align="center">
  <img src="docs/images/loft-logo.svg" width="88" alt="Agent Loft logo">
</p>

<h1 align="center">Agent Loft</h1>

<p align="center">
  <a href="packaging/LICENSE"><img src="https://img.shields.io/badge/License-MIT-009688.svg" alt="License: MIT"></a>
  <a href="https://github.com/YuZhengYYDS/Agent-Loft/releases"><img src="https://img.shields.io/github/v/release/YuZhengYYDS/Agent-Loft?include_prereleases" alt="Latest release"></a>
  <a href="https://github.com/YuZhengYYDS/Agent-Loft/actions/workflows/feature-parity.yml"><img src="https://github.com/YuZhengYYDS/Agent-Loft/actions/workflows/feature-parity.yml/badge.svg" alt="Feature parity check status"></a>
  <a href="https://github.com/YuZhengYYDS/Agent-Loft/stargazers"><img src="https://img.shields.io/github/stars/YuZhengYYDS/Agent-Loft?logo=github" alt="GitHub stars"></a>
</p>

<p align="center"><strong>A desktop workbench for several coding agents at once, with a pixel office that shows who is working</strong></p>

<p align="center">English · <a href="README.zh-CN.md">简体中文</a></p>

<p align="center"><a href="#overview">Overview</a> · <a href="#features">Features</a> · <a href="#download-and-install">Download</a> · <a href="#build">Build</a> · <a href="#contributing">Contributing</a></p>

Agent Loft is a macOS app that manages workspaces, terminals, task dispatch and a pixel office view for several coding agents (Claude Code, Codex and others) in one window. Everything runs locally, without cloud services.

## Overview

![The Agent Loft pixel office: a two-floor tower with the commander's office on top, five team members at their desks below, and the team member list on the right](docs/images/overview-tower.png)

The pixel office is a tower: the commander sits alone on the top floor, and every other agent has a desk on a team floor below.

## Features

- **Multi-floor pixel office.** A commander's office on the top floor and team offices of five desks each; a new floor opens when the others are full.
- **Employee badges.** Click a desk to see the member's badge: name, role, state, model and desk, the current task, and actions such as returning to the session, setting a role or changing the avatar.

  ![An employee badge in the side panel next to the tower, with name, role, state, current task and a Return to session button](docs/images/employee-badge.png)

- **Bots and group chats.** Each Bot has its own name, avatar and chats, and several Bots can answer in one group chat.
- **Avatars that follow the Bot.** A Bot's avatar is the same in the office, the Bots list and its chats; after a change, earlier group chat replies show the new avatar too.
- **Several Bots at work at once.** Each desk shows whether its member is working, waiting for you, done or failed, and a question mark marks a member waiting for your answer.

  ![Four members working at once while one waits for the owner's answer, with live counts in the top bar](docs/images/several-working.png)

- **Light and dark themes.**

  ![The pixel office in the dark theme, with night windows](docs/images/dark-theme.png)

- **English and Chinese interface.**

The screenshots are from a development build with sample data, in the Chinese interface.

## Download and install

The multi-floor tower shown here is on `main` and ships in the next release; v1.8.0 has the earlier office. To try it now, [build from source](#build).

- Releases: [Releases page](https://github.com/YuZhengYYDS/Agent-Loft/releases); [v1.8.0](https://github.com/YuZhengYYDS/Agent-Loft/releases/tag/v1.8.0) (a prerelease, macOS arm64 only). Download `Agent-Loft-1.8.0-macOS-arm64.zip`; `SHA256SUMS.txt` lets you verify it.
- Install: in an up-to-date clone of this repository (main), run `python3 packaging/tools/install_app.py <path to zip>`. It installs to `~/Applications/Agent Loft Preview/Agent Loft.app` (use `--target` for another path), quits the old app there, moves it to the Trash and opens the new one. Or by hand: quit the old app with ⌘Q, unzip, replace the old `Agent Loft.app` with the new one, then open it from Finder.
- The build is ad hoc signed and not notarized by Apple, so macOS blocks the first open: allow it in System Settings → Privacy & Security → Open Anyway.
- The command line tool is `agent-loft`.
- Windows: no Windows build of this app is published yet (the Windows ZIPs on older releases are the archived Python app). To build it yourself, see [packaging/WINDOWS.md](packaging/WINDOWS.md). The 1.8.0 Windows build is in progress ([#76](https://github.com/YuZhengYYDS/Agent-Loft/issues/76)).
- The Python v1.5.0 app is archived on branch [archive/python-v1.5](https://github.com/YuZhengYYDS/Agent-Loft/tree/archive/python-v1.5).

## Build

Production macOS build (Node 24; an isolated HOME/TMPDIR is recommended):

```sh
python3 -B packaging/build.py --runtime "$CACHE/Orca-1.4.312-arm64-mac.zip" \
  --offline-deps "$DEPS" --helper-source "$HELPERS" --output "$work/Agent Loft.app"
```

Add `--trial` for the trial build. Options, tests and Windows notes are in [packaging/README.md](packaging/README.md).

## Documentation

- [packaging/README.md](packaging/README.md): how the build works, install options, tests and upgrade notes
- [packaging/WINDOWS.md](packaging/WINDOWS.md): building on Windows
- [AGENTS.md](AGENTS.md): repository rules for coding agents

## Contributing

Repository rules, checks and conventions are in [AGENTS.md](AGENTS.md).

## Built on Orca

Agent Loft is based on [Orca v1.4.312](https://github.com/stablyai/orca/tree/v1.4.312), MIT, © Lovecast Inc. (license in [LICENSE](LICENSE); the copy shipped with the app is [packaging/ORCA-LICENSE](packaging/ORCA-LICENSE)). Agent Loft's own license is [packaging/LICENSE](packaging/LICENSE) (MIT).
