<p align="center">
  <img src="docs/images/loft-logo.svg" width="88" alt="Agent Loft 标志">
</p>

<h1 align="center">Agent Loft</h1>

<p align="center">
  <a href="packaging/LICENSE"><img src="https://img.shields.io/badge/License-MIT-009688.svg" alt="许可：MIT"></a>
  <a href="https://github.com/YuZhengYYDS/Agent-Loft/releases"><img src="https://img.shields.io/github/v/release/YuZhengYYDS/Agent-Loft?include_prereleases" alt="最新版本"></a>
  <a href="https://github.com/YuZhengYYDS/Agent-Loft/actions/workflows/feature-parity.yml"><img src="https://github.com/YuZhengYYDS/Agent-Loft/actions/workflows/feature-parity.yml/badge.svg" alt="功能对照检查状态"></a>
  <a href="https://github.com/YuZhengYYDS/Agent-Loft/stargazers"><img src="https://img.shields.io/github/stars/YuZhengYYDS/Agent-Loft?logo=github" alt="GitHub 星标数"></a>
</p>

<p align="center"><strong>同时管理多个编码代理的桌面工作台，谁在干活，像素办公室里一眼就能看到</strong></p>

<p align="center"><a href="README.md">English</a> · 简体中文</p>

<p align="center"><a href="#概览">概览</a> · <a href="#功能">功能</a> · <a href="#下载与安装">下载</a> · <a href="#构建">构建</a> · <a href="#参与贡献">参与贡献</a></p>

Agent Loft 是一个 macOS 应用，在一个窗口里管理多个编码代理（Claude Code、Codex 等）的工作区、终端、任务分派和像素办公室视图，全部在本机运行，不连接云服务。

## 概览

![Agent Loft 像素办公室：两层的办公楼，顶层是总指挥办公室，下面一层坐着五位团队成员，右侧是团队成员列表](docs/images/overview-tower.png)

像素办公室是一栋楼：总指挥独自坐在顶层，其他代理在下面的团队办公室里各有一个工位。

## 功能

- **多层像素办公室。** 顶层是总指挥办公室，下面每层团队办公室五个工位，坐满了就自动加一层。
- **员工工卡。** 点工位就能看到成员的工卡：名字、岗位、状态、模型和工位，当前任务，以及回到会话、设置岗位、更换头像等操作。

  ![办公楼旁边侧栏里的员工工卡，有名字、岗位、状态、当前任务和“回到会话”按钮](docs/images/employee-badge.png)

- **Bots 与群聊。** 每个 Bot 有自己的名字、头像和聊天，几个 Bot 可以在同一个群聊里回答。
- **头像跟着 Bot 走。** 办公室、Bots 列表和聊天里用的是同一个头像；换了头像以后，群聊里的旧回复也显示新头像。
- **多个 Bot 同时干活。** 每个工位都显示成员是在工作、等你回应、已完成还是异常；头顶的问号表示它在等你回答问题。

  ![四位成员同时工作，一位在等群主回答，顶栏显示实时计数](docs/images/several-working.png)

- **浅色和深色主题。**

  ![深色主题下的像素办公室，窗外是夜景](docs/images/dark-theme.png)

- **中文和英文界面。** 窗口缩到最小也能用：

  ![最小窗口（600×400）下的中文界面像素办公室](docs/images/narrow-window-zh.png)

截图来自开发版，用的是样例数据。

## 下载与安装

这里展示的多层办公楼已经在 `main` 上，会随下一个版本发布；v1.8.0 里还是之前的办公室。想现在试用，请[从源码构建](#构建)。

- 发布页：[Releases](https://github.com/YuZhengYYDS/Agent-Loft/releases)；[v1.8.0](https://github.com/YuZhengYYDS/Agent-Loft/releases/tag/v1.8.0)（预发布，仅 macOS arm64）。下载 `Agent-Loft-1.8.0-macOS-arm64.zip`，可用 `SHA256SUMS.txt` 核对。
- 安装：在本仓库最新的克隆（main 分支）里运行 `python3 packaging/tools/install_app.py <zip 路径>`。默认装到 `~/Applications/Agent Loft Preview/Agent Loft.app`（其他位置用 `--target`），它会正常退出那里的旧版、把旧版移入废纸篓，再打开新版。也可以手动：按 ⌘Q 完全退出旧版，解压，用新的 `Agent Loft.app` 替换旧版，再从访达打开。
- 本版使用临时签名（ad hoc），未经 Apple 公证，第一次打开会被 macOS 拦下：到“系统设置 → 隐私与安全性”点“仍要打开”。
- 命令行工具是 `agent-loft`。
- Windows：目前还没有发布本应用的 Windows 版（旧版本页面上的 Windows ZIP 是已存档的 Python 应用）。自己构建见 [packaging/WINDOWS.md](packaging/WINDOWS.md)；1.8.0 的 Windows 版正在准备（[#76](https://github.com/YuZhengYYDS/Agent-Loft/issues/76)）。
- 旧版 Python v1.5.0 应用存档于分支 [archive/python-v1.5](https://github.com/YuZhengYYDS/Agent-Loft/tree/archive/python-v1.5)。

## 构建

构建 macOS 正式版（需要 Node 24；建议使用独立的 HOME/TMPDIR）：

```sh
python3 -B packaging/build.py --runtime "$CACHE/Orca-1.4.312-arm64-mac.zip" \
  --offline-deps "$DEPS" --helper-source "$HELPERS" --output "$work/Agent Loft.app"
```

试用版加 `--trial`。参数、测试和 Windows 说明见 [packaging/README.md](packaging/README.md)。

## 文档

- [packaging/README.md](packaging/README.md)：构建流程、安装选项、测试和升级说明
- [packaging/WINDOWS.md](packaging/WINDOWS.md)：在 Windows 上构建
- [AGENTS.md](AGENTS.md)：给编码代理的仓库规则

## 参与贡献

仓库规则、检查和约定见 [AGENTS.md](AGENTS.md)。

## 基于 Orca

Agent Loft 基于 [Orca v1.4.312](https://github.com/stablyai/orca/tree/v1.4.312)，MIT，© Lovecast Inc.（许可见 [LICENSE](LICENSE)，随应用附带的副本为 [packaging/ORCA-LICENSE](packaging/ORCA-LICENSE)）。Agent Loft 自己的许可见 [packaging/LICENSE](packaging/LICENSE)（MIT）。
