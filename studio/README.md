# Agent Loft · 开发工作台（v1.6.3）

[English](#english) · [返回项目首页](../README.md)

Agent Loft v1.6.3 是面向 **macOS Apple Silicon (arm64)** 的本机优先开发工作台（纯桌面端，不启用云服务、遥测与移动端功能）。打开即可添加本地文件夹或 Git 仓库，在不同工作区（Git worktree）中并行运行智能体对话、终端与事项，在 Git 工作区按 **⌘⇧G** 打开右侧栏 **源代码控制** 查看 Git 差异。

![工作台内的像素办公室，Codex 工位可新建聊天、打开终端或返回已有会话](preview/workbench.png)

## 像素办公室

点窗口左上角标题栏的 **像素办公室** 按钮（紧凑或仅图标模式下为 Agent Loft 图标，悬停提示 `Agent Loft · 像素办公室`，右键可切换显示图标或名称），选择 Codex、Antigravity 或 Claude Code 的工位。可以在当前工作区启动对话或终端，也可以点击已有会话回到对应的工作区。工位状态来自工作台的真实会话。

## 让 Bots 一起讨论

1. 在侧栏 **Bots** 下创建至少两个名字不同的本机 Bot。每个 Bot 都要有可用的模型和登录配置。
2. 点 **Bots → ＋ → 新建群组**，选中成员，点击 **创建**。
3. 用 `@名字` 指定先发言的成员，或用 `@everyone` 邀请所有成员回答。Bot 在回复正文里点名另一位成员时，对方可以接着回答。

例如，群里有“策划”和“评审”两个 Bot，想让它们按顺序讨论，可以只点名第一位。

> @策划 先写一个两步方案，然后在回复里用 @ 点名评审，请它检查遗漏。

## 命令行与本机辅助组件

- **CLI 入口**：打包脚本将 [macos-cli](macos-cli) 安装为应用内的 `Contents/Resources/bin/agent-loft`，可在应用设置中注册到 `PATH`，统一通过 `agent-loft` 调用。
- **签名助手**：正式版原样复用已验证的 1.6.1 正式包内的 `Agent Loft Menu Bar.app` 和 `Agent Loft Computer Use.app`，两者版本仍为 1.6.1。主应用、Electron Helpers 和 CLI 为 1.6.3。
- **本机凭据模块**：打包脚本通过 [vault/build.py](vault/build.py) 用 Xcode 命令行工具中的 clang 和 swiftc 将 [vault/](vault/) 编译为 `Contents/Resources/LoftVault.node` 并临时签名。它在首次启动时以只读方式迁移旧钥匙串凭据，之后凭据由 `.loft-vault/key` 本机密钥以 AES-256-GCM 加密。
- **电脑操控**：按需授权辅助功能和屏幕录制。对端或令牌校验失败请检查版本和安装路径，勿反复重置授权。屏幕录制绑定主应用的临时签名，升级后可能需要重新授权；辅助功能由 1.6.1 电脑操控助手持有，升级后保留。

## 本机构建

构建管线按顺序应用 [core.patch](core.patch)、编号补丁目录 [patches/](patches/)、品牌替换 [brand.py](brand.py)、资源准备 [loft_resources.py](loft_resources.py) 与去移动端校验 [mobile_web.py](mobile_web.py)，产品版本号由 [product.json](product.json) 控制（v1.6.3 发行目标）。

离线复现需要 macOS 13.4+ Apple Silicon、Xcode 命令行工具、Python 3.9+、Git、Node.js 24 和一个干净的源码副本。准备好同一 APFS 卷上可信的 1.4.312 依赖镜像（`DEPS` 指向含根目录、process-host 和三个 Windows 原生包的 node_modules 的已准备核心目录），以及 [upstream.json](upstream.json) 锁定的两个归档。此路径不运行 pnpm。

将 1.6.1 对端修复候选 ZIP（SHA-256 `668c1453f1e8c6e1fea6164c65b60275a8832635df3d1301f533b53ae6c9c42c`）离线解压，`HELPERS` 指向其中的 Agent Loft.app。[固定清单](tools/helpers-1.6.1.json) 逐项记录两个助手的完整目录、权限位、文件 SHA-256 和 CDHash。[校验程序](tools/pinned_helpers.py) 在复制前后及外包签名后核验文件树、版本、标识及深度严格签名。输入不符即停止，不会重编、重签助手。请先设置绝对路径变量 `CACHE`、`DEPS`、`HELPERS`，在仓库根目录执行。

```sh
set -eu
work="$(mktemp -d "$PWD/build-arm64-XXXXXX")"
mkdir "$work/home" "$work/tmp"
export HOME="$work/home" CFFIXED_USER_HOME="$work/home" TMPDIR="$work/tmp"
export COREPACK_ENABLE_NETWORK=0 npm_config_offline=true
app="$work/Agent Loft.app"
python3 -B studio/build.py --source "$CACHE/source-1.4.312.tgz" \
  --runtime "$CACHE/Orca-1.4.312-arm64-mac.zip" \
  --offline-deps "$DEPS" --helper-source "$HELPERS" --output "$app"
codesign --verify --strict --deep "$app"
python3 -B studio/tools/check_orca_residue.py "$app" --expect-version 1.6.3
ditto -c -k --keepParent "$app" "$work/Agent-Loft-1.6.3-macOS-arm64.zip"
```

生成的 `.loft-core/` 由构建脚本管理。更新上游版本或补丁前，请先将该目录移走以保留本地修改。

工作台配置保存在 `~/Library/Application Support/Agent Loft/`，与旧版 v1.5.0 的 `~/Library/Application Support/RelayDesk/` 相互独立。请将其中的 `.loft-vault` 密钥与数据一起备份。各智能体工具使用自己的登录和权限，调用模型时可能向服务商发送项目内容。

本机构建采用临时签名（ad-hoc signing），未经 Apple 公证，使用手动更新。桌面工作台基于 [Orca v1.4.312](https://github.com/stablyai/orca/tree/v1.4.312)，版本与校验值见 [upstream.json](upstream.json)，上游 MIT 许可声明见 [ORCA-LICENSE](ORCA-LICENSE)。

## English

[Back to English README](../README.en.md)

Agent Loft v1.6.3 is a local-first desktop workbench for **macOS Apple Silicon (arm64)** (desktop-only, with cloud services, telemetry, and mobile components disabled). Add a local folder or Git repository, use separate worktrees for parallel tasks, track items, and press **⌘⇧G** in Git workspaces to open **Source Control** in the right sidebar and review changes. Select **Pixel office** in the top-left title bar (shown as the Agent Loft icon with tooltip `Agent Loft · Pixel office` in compact or icon-only mode), then click a desk to start a chat, open a terminal, or resume an existing session.

To start a group discussion, create at least two local bots with distinct names and configured models. Choose **Bots → + → New group**, select the members, and create the group. Use `@name` to address one member or `@everyone` to ask everyone. A bot can bring another member into the discussion by mentioning that member in its reply.

### CLI & Native Helpers

- **CLI entrypoint**: The bundler installs [macos-cli](macos-cli) as `Contents/Resources/bin/agent-loft` inside the app bundle. Install it onto your `PATH` from app Settings and invoke it with `agent-loft`.
- **Native Swift helpers** remain at 1.6.1. Production copies the signed Menu Bar and Computer Use apps from a verified local bundle without recompiling or signing either helper. The main app, Electron Helpers and CLI use 1.6.3.
- **Local credential module**: The bundler uses [vault/build.py](vault/build.py) to compile [vault/](vault/) with clang and swiftc from the Xcode Command Line Tools into `Contents/Resources/LoftVault.node` and ad hoc signs it. It migrates old keychain credentials read-only on the first launch; after that, credentials are encrypted with AES-256-GCM under the local `.loft-vault/key`.
- **Computer Use** requires Accessibility for UI inspection and Screen Recording for screenshots. Check the running installation for peer or token failures. Avoid resetting permissions repeatedly. Screen Recording is tied to the main app’s ad hoc signature and may need a new grant after an update; Accessibility belongs to the 1.6.1 Computer Use helper and carries over.

### Local Build

The build pipeline applies [core.patch](core.patch) followed by the numbered patches in [patches/](patches/), branding via [brand.py](brand.py), resource staging via [loft_resources.py](loft_resources.py), and desktop-only verification via [mobile_web.py](mobile_web.py), with bundle version configured in [product.json](product.json) (v1.6.3 release target).

For an offline build, follow the [commands above](#本机构建) from a fresh checkout on macOS 13.4+ Apple Silicon with Command Line Tools, Git, Python 3.9+ and Node.js 24. Set absolute paths for `CACHE` (both locked archives), `DEPS` (trusted prepared 1.4.312 core on the same APFS volume with all five dependency trees) and `HELPERS` (the extracted 1.6.1 production Agent Loft.app from the verified peer-fix ZIP identified above). The [manifest](tools/helpers-1.6.1.json) pins paths, modes, SHA-256 and CDHash. A mismatch or signature failure stops packaging. Run `python3 -B -m unittest discover -s studio/tools -p 'test_*.py'` to run the studio tool tests. This ad-hoc signed build has no Apple notarization and uses manual updates.

The workbench stores its profile in `~/Library/Application Support/Agent Loft/`, independent of legacy v1.5.0 records in `~/Library/Application Support/RelayDesk/`. Back up its `.loft-vault` key together with the data. Each agent uses its own sign-in and permissions, and model requests may send project content to your provider. The desktop code builds on [Orca v1.4.312](https://github.com/stablyai/orca/tree/v1.4.312) (locked in [upstream.json](upstream.json)) under its [MIT license](ORCA-LICENSE).
