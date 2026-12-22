# Agent Loft 桌面版

旧版 Python v1.5.0 应用存档于分支 [archive/python-v1.5](https://github.com/YuZhengYYDS/Agent-Loft/tree/archive/python-v1.5)；Windows 版见 [packaging/WINDOWS.md](packaging/WINDOWS.md)。The Python v1.5.0 app is archived on branch [archive/python-v1.5](https://github.com/YuZhengYYDS/Agent-Loft/tree/archive/python-v1.5); Windows guide: [packaging/WINDOWS.md](packaging/WINDOWS.md).

## 中文

本仓库是 Agent Loft 桌面工作台（macOS 应用）的源码。Agent Loft 在一个窗口里管理多个编码代理（Claude Code、Codex 等）的工作区、终端、任务分派和像素办公室视图，全部在本机运行，不连接云服务。

基于 [Orca v1.4.312](https://github.com/stablyai/orca/tree/v1.4.312)，MIT，© Lovecast Inc.（许可见 [LICENSE](LICENSE)，随应用附带的副本为 [packaging/ORCA-LICENSE](packaging/ORCA-LICENSE)）。Agent Loft 自己的许可见 [packaging/LICENSE](packaging/LICENSE)。

### 下载与安装

- 发布页：[Releases](https://github.com/YuZhengYYDS/Agent-Loft/releases)；[v1.8.0](https://github.com/YuZhengYYDS/Agent-Loft/releases/tag/v1.8.0)（预发布，仅 macOS arm64）。下载 `Agent-Loft-1.8.0-macOS-arm64.zip`，可用 `SHA256SUMS.txt` 核对。
- 安装：在本仓库最新的克隆（main 分支）里运行 `python3 packaging/tools/install_app.py <zip 路径>`。默认装到 `~/Applications/Agent Loft Preview/Agent Loft.app`（其他位置用 `--target`），它会正常退出那里的旧版、把旧版移入废纸篓，再打开新版。也可以手动：按 ⌘Q 完全退出旧版，解压，用新的 `Agent Loft.app` 替换旧版，再从访达打开。
- 本版使用临时签名（ad hoc），未经 Apple 公证，第一次打开会被 macOS 拦下：到“系统设置 → 隐私与安全性”点“仍要打开”。
- 命令行工具是 `agent-loft`。
- Windows：目前还没有发布本应用的 Windows 版（旧版本页面上的 Windows ZIP 是已存档的 Python 应用）。自己构建见 [packaging/WINDOWS.md](packaging/WINDOWS.md)；1.8.0 的 Windows 版正在准备（[#76](https://github.com/YuZhengYYDS/Agent-Loft/issues/76)）。

### 升级到 1.8.0

- 升级不能回退：第一次启动会迁移并搬走数据，1.7.x 读不了；启动 1.8.0 后不要用 `install_app.py --rollback`。
- `orca` 命令已移除，请改用 `agent-loft`（脚本、别名和自建链接要手动改）。
- 自己设置的环境变量 `ORCA_*` 要改成 `AGENT_LOFT_*`；1.8.0 不再读旧名。
- macOS：重新授权屏幕录制，1.8.0 的应用签名变了。
- 内置浏览器的登录状态可能丢失，请备好密码和两步验证。
- 所有电脑一起升级，远程主机（SSH）、WSL 和多台电脑共用同一主机或同步文件夹时尤其如此。
- 为 1.7.x 写的插件要更新。

详情见[发布说明](https://github.com/YuZhengYYDS/Agent-Loft/releases/download/v1.8.0/RELEASE-NOTES-1.8.0.md)。

### 构建

构建 macOS 正式版（需要 Node 24；建议使用独立的 HOME/TMPDIR）：

```sh
python3 -B packaging/build.py --runtime "$CACHE/Orca-1.4.312-arm64-mac.zip" \
  --offline-deps "$DEPS" --helper-source "$HELPERS" --output "$work/Agent Loft.app"
```

试用版加 `--trial`。参数、测试和 Windows 说明见 [packaging/README.md](packaging/README.md)，给编码代理的仓库规则见 [AGENTS.md](AGENTS.md)。

## English

This repository holds the source of the Agent Loft desktop workbench (the macOS app). Agent Loft manages workspaces, terminals, task dispatch and a pixel office view for several coding agents (Claude Code, Codex and others) in one window. Everything runs locally, without cloud services.

Based on [Orca v1.4.312](https://github.com/stablyai/orca/tree/v1.4.312), MIT, © Lovecast Inc. (license in [LICENSE](LICENSE); the copy shipped with the app is [packaging/ORCA-LICENSE](packaging/ORCA-LICENSE)). Agent Loft's own license is [packaging/LICENSE](packaging/LICENSE).

### Download and install

- Releases: [Releases page](https://github.com/YuZhengYYDS/Agent-Loft/releases); [v1.8.0](https://github.com/YuZhengYYDS/Agent-Loft/releases/tag/v1.8.0) (a prerelease, macOS arm64 only). Download `Agent-Loft-1.8.0-macOS-arm64.zip`; `SHA256SUMS.txt` lets you verify it.
- Install: in an up-to-date clone of this repository (main), run `python3 packaging/tools/install_app.py <path to zip>`. It installs to `~/Applications/Agent Loft Preview/Agent Loft.app` (use `--target` for another path), quits the old app there, moves it to the Trash and opens the new one. Or by hand: quit the old app with ⌘Q, unzip, replace the old `Agent Loft.app` with the new one, then open it from Finder.
- The build is ad hoc signed and not notarized by Apple, so macOS blocks the first open: allow it in System Settings → Privacy & Security → Open Anyway.
- The command line tool is `agent-loft`.
- Windows: no Windows build of this app is published yet (the Windows ZIPs on older releases are the archived Python app). To build it yourself, see [packaging/WINDOWS.md](packaging/WINDOWS.md). The 1.8.0 Windows build is in progress ([#76](https://github.com/YuZhengYYDS/Agent-Loft/issues/76)).

### Upgrading to 1.8.0

- The upgrade cannot be undone: the first start migrates and moves your data, which 1.7.x cannot read. Do not use `install_app.py --rollback` after starting 1.8.0.
- The `orca` command is gone; use `agent-loft` (update scripts, aliases and links you made yourself).
- Rename environment variables you set yourself from `ORCA_*` to `AGENT_LOFT_*`; 1.8.0 no longer reads the old names.
- macOS: grant Screen Recording again; the app's signature changed in 1.8.0.
- Logins in the built-in browser may be lost; keep passwords and two-factor codes at hand.
- Upgrade every computer together, especially with remote hosts (SSH), WSL, or several computers sharing one host or synced folder.
- Plugins written for 1.7.x need updating.

Details are in the [release notes](https://github.com/YuZhengYYDS/Agent-Loft/releases/download/v1.8.0/RELEASE-NOTES-1.8.0.md).

### Build

Production macOS build (Node 24; an isolated HOME/TMPDIR is recommended): the command in the Chinese section above (`python3 -B packaging/build.py --runtime "$CACHE/Orca-1.4.312-arm64-mac.zip" …`). Add `--trial` for the trial build. Options, tests and Windows notes are in [packaging/README.md](packaging/README.md); repository rules for coding agents are in [AGENTS.md](AGENTS.md).
