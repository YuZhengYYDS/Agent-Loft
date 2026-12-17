# Agent Loft · 开发工作台

[English](#english) · [返回项目首页](../README.md)

打开 Agent Loft 就是开发工作台。添加本地文件夹或 Git 仓库，在不同工作树里并行运行任务。按 **⌘⇧G** 查看文件改动。

![工作台内的像素办公室，Codex 工位可新建聊天、打开终端或返回已有会话](preview/workbench.png)

## 像素办公室

点左上角 **像素办公室**，选择 Codex、Antigravity 或 Claude Code 的工位。可以在当前工作区启动对话或终端，也可以点击已有会话回到对应的工作区。工位状态来自工作台的真实会话。

## 让 Bots 一起讨论

1. 在侧栏 **Bots** 下创建至少两个名字不同的本机 Bot。每个 Bot 都要有可用的模型和登录配置。
2. 点 **Bots → ＋ → 新建群组**，选中成员，点击 **创建**。
3. 用 `@名字` 指定先发言的成员，或用 `@everyone` 邀请所有成员回答。Bot 在回复正文里点名另一位成员时，对方可以接着回答。

例如，群里有“策划”和“评审”两个 Bot，想让它们按顺序讨论，可以只点名第一位。

> @策划 先写一个两步方案，然后在回复里用 @ 点名评审，请它检查遗漏。

## 本机构建

本地预览版已在 Apple 芯片 Mac 上验证。需要 Xcode 命令行工具、Python 3.9+、Node.js 24、pnpm 12.18.0、Git、curl 和 tar。在仓库根目录执行以下命令。建议将输出放在云同步目录之外，避免 Finder 扩展属性干扰签名校验。

```sh
app="$HOME/Applications/Agent Loft Preview/Agent Loft.app"
python3 -B studio/build.py --output "$app"
codesign --verify --strict --deep "$app"
open "$app"
```

首次构建会下载并校验源码和 Mac 运行时，安装锁定的依赖，检查类型并打包。若目标已存在，请换一个输出目录。使用 `--prepare-only` 可以只准备源码，使用 `--compile-only` 可以在编译后停止。生成的 `.loft-core/` 由构建脚本管理。更新上游版本或补丁前，先把这个目录移走，保留其中的本地修改。

工作台配置保存在 `~/Library/Application Support/Agent Loft/`。新版独立运行，不启动 v1.5.0 的团队服务，原先的任务记录保留在 `~/Library/Application Support/RelayDesk/`。各工具使用自己的登录和权限，调用模型时可能向服务商发送项目内容。

预览版采用本机临时签名，未经过 Apple 公证，使用手动更新。桌面工作台基于 [Orca v1.4.312](https://github.com/stablyai/orca/tree/v1.4.312)，版本和校验值见 [upstream.json](upstream.json)。保留[上游 MIT 许可](ORCA-LICENSE)。

## English

Agent Loft opens directly in the workbench. Add a local folder or Git repository, use separate worktrees for parallel tasks, and review changes with **⌘⇧G**. Select **Pixel office** in the title bar, then click a desk to start a chat, open a terminal, or resume an existing session.

To start a group discussion, create at least two local bots with distinct names and configured models. Choose **Bots → + → New group**, select the members and create the group. Use `@name` to address one member or `@everyone` to ask everyone. A bot can bring another member into the discussion by mentioning that member in its reply.

Run the [build commands above](#本机构建) from the repository root on macOS with Xcode Command Line Tools, Python 3.9+, Node.js 24, pnpm 12.18.0, Git, curl and tar. Choose an unused output directory outside cloud storage. This ad hoc signed preview was tested on Apple silicon. It uses manual updates and has no Apple notarization.

The workbench stores its profile in `~/Library/Application Support/Agent Loft/`. It runs independently of the v1.5.0 team service. Previous task records remain in `~/Library/Application Support/RelayDesk/`. Each agent uses its own sign-in and permissions. Model requests may send project content to your provider. The desktop code builds on [Orca v1.4.312](https://github.com/stablyai/orca/tree/v1.4.312) under its [MIT license](ORCA-LICENSE).
