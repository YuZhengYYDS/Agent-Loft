# Agent Loft 桌面版

旧版 Python v1.5.0 应用存档于分支 [archive/python-v1.5](https://github.com/YuZhengYYDS/Agent-Loft/tree/archive/python-v1.5)；Windows 版见 [packaging/WINDOWS.md](packaging/WINDOWS.md)。The Python v1.5.0 app is archived on branch [archive/python-v1.5](https://github.com/YuZhengYYDS/Agent-Loft/tree/archive/python-v1.5); Windows guide: [packaging/WINDOWS.md](packaging/WINDOWS.md).

## 中文

本仓库是 Agent Loft 桌面工作台（macOS 应用）的源码。Agent Loft 在一个窗口里管理多个编码代理（Claude Code、Codex 等）的工作区、终端、任务分派和像素办公室视图，全部在本机运行，不连接云服务。

基于 [Orca v1.4.312](https://github.com/stablyai/orca/tree/v1.4.312)，MIT，© Lovecast Inc.（许可见 [LICENSE](LICENSE)，随应用附带的副本为 [packaging/ORCA-LICENSE](packaging/ORCA-LICENSE)）。Agent Loft 自己的许可见 [packaging/LICENSE](packaging/LICENSE)。

构建 macOS 正式版（需要 Node 24；建议使用独立的 HOME/TMPDIR）：

```sh
python3 -B packaging/build.py --runtime "$CACHE/Orca-1.4.312-arm64-mac.zip" \
  --offline-deps "$DEPS" --helper-source "$HELPERS" --output "$work/Agent Loft.app"
```

试用版加 `--trial`。参数、测试和 Windows 说明见 [packaging/README.md](packaging/README.md)，给编码代理的仓库规则见 [AGENTS.md](AGENTS.md)。

## English

This repository holds the source of the Agent Loft desktop workbench (the macOS app). Agent Loft manages workspaces, terminals, task dispatch and a pixel office view for several coding agents (Claude Code, Codex and others) in one window. Everything runs locally, without cloud services.

Based on [Orca v1.4.312](https://github.com/stablyai/orca/tree/v1.4.312), MIT, © Lovecast Inc. (license in [LICENSE](LICENSE); the copy shipped with the app is [packaging/ORCA-LICENSE](packaging/ORCA-LICENSE)). Agent Loft's own license is [packaging/LICENSE](packaging/LICENSE).

Production macOS build (Node 24; an isolated HOME/TMPDIR is recommended): the command above. Add `--trial` for the trial build. Options, tests and Windows notes are in [packaging/README.md](packaging/README.md); repository rules for coding agents are in [AGENTS.md](AGENTS.md).
