<div align="center">

# <img src="web/img/loft.svg" width="40" height="40" align="absmiddle" alt=""> Agent Loft

[![MIT 许可证](https://img.shields.io/github/license/YuZhengYYDS/Agent-Loft?style=flat-square&label=License&color=6366f1)](LICENSE) [![最新发行版](https://img.shields.io/github/v/release/YuZhengYYDS/Agent-Loft?include_prereleases&style=flat-square&label=Release&color=2563eb)](https://github.com/YuZhengYYDS/Agent-Loft/releases/tag/v1.6.3) [![主分支构建与测试状态](https://img.shields.io/github/actions/workflow/status/YuZhengYYDS/Agent-Loft/verify.yml?branch=main&style=flat-square&label=CI)](https://github.com/YuZhengYYDS/Agent-Loft/actions/workflows/verify.yml) [![仅支持 macOS Apple Silicon](https://img.shields.io/badge/Platform-macOS%20Apple%20Silicon-64748b?style=flat-square)](#download)

**简体中文**　·　[English (EN)](README.en.md)

**面向 macOS 的本机多智能体开发工作台**

在同一窗口管理项目与 Git 工作区、开展智能体对话与终端会话、审查 Git 差异、追踪事项，并在 Bots 群组与像素办公室中并行协作。

[📦 下载 v1.6.3](#download)　 [✨ 核心功能](#features)　 [🔐 权限与电脑操控](#permissions)　 [💻 命令行工具](#cli)　 [🛠️ 本机构建](studio/README.md)

</div>

![Agent Loft 开发工作台与像素办公室](studio/preview/workbench.png)

<a id="download"></a>

## 📦 下载

[**Release v1.6.3**](https://github.com/YuZhengYYDS/Agent-Loft/releases/tag/v1.6.3) · 2026 年 12 月 18 日 · [SHA256SUMS.txt 校验文件](https://github.com/YuZhengYYDS/Agent-Loft/releases/download/v1.6.3/SHA256SUMS.txt) · [全部版本](https://github.com/YuZhengYYDS/Agent-Loft/releases)

| 系统 | 处理器 | 发行包 | 校验 |
| --- | --- | --- | --- |
| 🍎 macOS 13.4+ | Apple Silicon (arm64) | [Agent-Loft-1.6.3-macOS-arm64.zip](https://github.com/YuZhengYYDS/Agent-Loft/releases/download/v1.6.3/Agent-Loft-1.6.3-macOS-arm64.zip) | [SHA256SUMS.txt](https://github.com/YuZhengYYDS/Agent-Loft/releases/download/v1.6.3/SHA256SUMS.txt) |

**仅支持 macOS Apple Silicon (arm64) 桌面端**——不提供移动端应用、Windows 构建或 Intel Mac 构建。

> 如需旧版（含 Windows 支持），请前往历史版本 [v1.5.0](https://github.com/YuZhengYYDS/Agent-Loft/releases/tag/v1.5.0)。

<a id="first-launch"></a>

## 🚀 首次启动与安全校验

Agent Loft v1.6.3 采用本机临时签名（ad-hoc signing），未经过 Apple 公证。首次使用请按以下步骤核验并启动：

1. **先验证官方来源与 SHA-256 校验值**：确认压缩包下载自上方官方 GitHub Release，同时下载 [`SHA256SUMS.txt`](https://github.com/YuZhengYYDS/Agent-Loft/releases/download/v1.6.3/SHA256SUMS.txt)，并在终端计算压缩包校验值与之逐字比对：
   ```bash
   shasum -a 256 Agent-Loft-1.6.3-macOS-arm64.zip
   ```
2. **解压并移入应用程序目录**：确认校验值一致后解压，将 `Agent Loft.app` 拖入 `/Applications`（建议避免放在云同步目录，以免扩展属性影响签名校验）。
3. **通过 macOS 系统界面首次打开**：右键点击 `Agent Loft.app` → 选择 **打开**；若系统提示无法验证开发者，请前往 **系统设置 → 隐私与安全性**，在底部点击 **仍要打开**。

<a id="features"></a>

## ✨ 核心功能

- **📁 项目与工作区（Git Worktrees）**　添加本地文件夹或 Git 仓库，为不同任务创建独立工作区，在同一仓库上并行推进而不互相覆盖改动。
- **💬 智能体对话与集成终端**　在工作区内直接开启智能体对话或集成终端，复用你本机已安装并登录的命令行工具。
- **🏢 像素办公室**　点击窗口左上角标题栏的 **像素办公室** 按钮（紧凑或仅图标模式下显示为 Agent Loft 图标，悬停提示为 `Agent Loft · 像素办公室`，可右键切换「只显示办公室图标」/「显示办公室名称」），通过 Codex、Antigravity 和 Claude Code 工位实时查看工作台会话状态，发起新对话、打开终端或直接回到对应工作区。
- **🔍 Git 差异与源代码控制**　在 Git 工作区中，按 `⌘⇧G` 或点击右侧栏的 **源代码控制** 图标，即可在同一窗口查看文件改动、暂存区与提交历史，审查智能体修改无需切换工具。
- **🤖 Bots 与群组协作**　创建多个配置独立模型的本机 Bot，组建 Bot 群组进行分工讨论；Bot 在回复中 `@` 另一位成员时可自然接力。
- **📋 事项（Items）**　在工作台内集中记录和追踪事项，并与对应的工作区、对话及 Bot 运行关联。
- **🎨 Studio Loft 视觉风格**　内置 **Studio Loft Light** 与 **Studio Loft Dark** 主题，支持本地主题、语言包与侧栏插件扩展。

<div align="center">
<table>
<tr>
  <td align="center" width="240">
    <a href="https://developers.openai.com/codex/cli/"><img src="web/img/codex.svg" width="48" height="48" alt=""><br><strong>Codex</strong></a><br>
    <code>codex</code><br>对话、终端与工位协同
  </td>
  <td align="center" width="240">
    <a href="https://antigravity.google/docs/cli/headless/"><img src="web/img/agy.svg" width="48" height="48" alt=""><br><strong>Antigravity</strong></a><br>
    <code>agy</code><br>多步骤分析与代码执行
  </td>
  <td align="center" width="240">
    <a href="https://code.claude.com/docs/en/cli-reference"><img src="web/img/claude.svg" width="48" height="48" alt=""><br><strong>Claude Code</strong></a><br>
    <code>claude</code><br>代码编辑与审查
  </td>
</tr>
</table>
</div>

### 🧭 快速上手

1. **添加项目与工作区**：打开 Agent Loft，添加本地项目文件夹或 Git 仓库，按需新建工作区并行处理任务。
2. **启动对话或终端**：在工作区内选择已登录的智能体开启对话或终端，也可以点击窗口左上角标题栏的 **像素办公室** 按钮（或仅图标模式下的 Agent Loft 图标）从工位切入。
3. **审查与追踪**：在 Git 工作区按 `⌘⇧G` 打开右侧栏 **源代码控制** 查看文件差异，在 **事项** 中整理待办与进展，或创建 **Bots 群组** 让多名成员协作。

<details>
<summary>🤖 如何创建 Bots 群组协作</summary>

1. 在侧栏 **Bots** 下创建至少两个不同名称的本机 Bot，并分别为其配置可用的模型与登录状态。
2. 点击 **Bots → ＋ → 新建群组**，选择参与成员并创建。
3. 在群组中输入 `@名字` 指定先发言的成员，或使用 `@everyone` 邀请全部成员回答；成员在回复中用 `@` 点名其他成员时，对方可接着回复。

</details>

<a id="permissions"></a>

## 🔐 权限与电脑操控

按需在 macOS **系统设置 → 隐私与安全性** 核对当前安装的权限。只读取辅助功能树时可使用 `--no-screenshot`，无需录屏。

| macOS 权限 | 用途 |
| --- | --- |
| **辅助功能（Accessibility）** | 允许执行窗口交互与键鼠操作 |
| **录屏与系统录音（Screen & System Audio Recording）** | 允许捕获屏幕内容以感知当前界面状态 |

> [!IMPORTANT]
> - **区分系统权限与内部连接故障**：遇到 `computer-use agent peer is not authorized` 或 token 错误时，请核对当前运行的应用版本、路径和辅助进程。此类错误无法证明系统权限缺失。
> - **升级后可能需重新授权屏幕录制**：屏幕录制权限绑定主应用的临时签名，升级后可能需要重新授权；截图时 macOS 检查的是主应用，而非电脑操控助手。辅助功能由电脑操控助手（仍为 1.6.1）持有，升级后保留。
> - **请勿反复重置系统权限**：不建议将反复删除或重置 macOS TCC / 系统隐私权限条目作为常规排障操作；仅在下方屏幕录制情形下执行一次。

<details>
<summary>🖥️ 升级后屏幕录制仍为开启但截图失败</summary>

以下步骤已在维护者本机验证：

1. 退出 Agent Loft，在终端运行（无需 sudo，仅清除主应用的屏幕录制授权）：
   ```bash
   /usr/bin/tccutil reset ScreenCapture com.yuzheng.agentloft.studio
   ```
2. 前往 **系统设置 → 隐私与安全性 → 录屏与系统录音**，点击 **＋** 重新添加 `Agent Loft.app`。
3. 重新打开 Agent Loft。

</details>

### 🔑 本机凭据密钥与钥匙串

自 v1.6.3 起，Agent Loft 不再使用 macOS 钥匙串保存自身凭据，启动和更新时不再请求「Agent Loft Safe Storage」。

- **本机密钥**：每个数据目录生成一把随机 256 位密钥，默认位于 `~/Library/Application Support/Agent Loft/.loft-vault/key`（目录权限 700，文件权限 600）；凭据值使用 AES-256-GCM 加密。
- **同用户可读**：以同一用户身份运行的其他进程可以读取该密钥。
- **一并备份**：请将 `.loft-vault` 密钥与数据一起备份；密钥丢失后需要重新输入已保存的凭据。
- **回退限制**：回退到 v1.6.2 无法读取 v1.6.3 保存的凭据。请勿删除钥匙串中旧的「Agent Loft Safe Storage」条目。
- **用量统计（macOS）**：不再读取 Claude 用量；Cursor 与 Antigravity 用量需手动刷新或读取，以免后台弹出钥匙串提示。

<details>
<summary>⬆️ 从保存过凭据的旧版本升级</summary>

1. 首次启动时，应用以只读方式读取一次旧钥匙串条目，重新加密凭据并保留原文件备份；macOS 可能请求一次钥匙串访问。
2. 若访问被拒绝或迁移失败，原数据保持不变，应用会进入临时会话并显示中文提示。请退出后带 `--retry-loft-credentials` 重新启动以重试：
   ```bash
   open -a "/Applications/Agent Loft.app" --args --retry-loft-credentials
   ```
3. 全新安装及之后的升级不会访问钥匙串。

</details>

<a id="cli"></a>

## 💻 命令行工具（`agent-loft`）

桌面应用内置 `agent-loft` 命令行入口。你可以在 Agent Loft 的 **设置** 中将其安装到 `PATH`，或直接调用应用包内路径：

```bash
"/Applications/Agent Loft.app/Contents/Resources/bin/agent-loft" --version
```

安装到 `PATH` 后，常用命令示例：

```bash
agent-loft --version
agent-loft --help
agent-loft open .
```

<details>
<summary>📋 查看更多 agent-loft 命令行用法</summary>

- 使用 `agent-loft <子命令> --help` 查看工作区（`worktree`）、终端（`terminal`）、Bots（`bot`）、自动化（`automations`）及本地插件（`plugin`）等子命令参数。
- 命令行直接与本机运行的 Agent Loft 工作台交互，无需额外云端账号或中继服务。

</details>

<a id="privacy"></a>

## 🛡️ 本地优先与数据隐私

- **纯本机运行**：Agent Loft v1.6.3 为本地优先桌面工作台，不需要云端账号、不启用遥测，也不包含移动端同步或云中继。
- **本机配置目录**：工作台设置与本地状态保存在 `~/Library/Application Support/Agent Loft/`。
- **模型与凭据边界**：各智能体命令行工具使用你本机各自的登录凭据与额度，执行任务时可能将提示词和相关项目文件发送给对应的模型服务商；发起会话前请留意敏感内容。

<a id="build"></a>

## 🛠️ 本机构建与测试

完整的 macOS 本机构建流程、补丁管线与依赖要求请见 [studio/README.md](studio/README.md)。

<details>
<summary>🔧 常用构建与验证命令</summary>

```bash
# 本机构建 macOS 桌面应用（需 macOS 13.4+ Apple Silicon、Xcode 命令行工具、Python 3.9+、Node.js 24、pnpm 12.18.0、Git、curl、tar）
# HELPERS 指向已验收的 1.6.1 正式版 Agent Loft.app。离线命令见 studio/README.md。
python3 -B studio/build.py --helper-source "$HELPERS" --output "$PWD/dist/Agent Loft.app"
codesign --verify --strict --deep "$PWD/dist/Agent Loft.app"

# 运行仓库测试
python3 -B -m unittest discover -s tests
python3 -B -m unittest discover -s studio/tools -p 'test_*.py'
node --test tests/test_ui.js
```

</details>

## 📄 许可证

Agent Loft 是独立开源项目，按 [MIT 许可证](LICENSE) 开源。桌面工作台基于 Orca（MIT，© Lovecast Inc.），上游许可声明见 [studio/ORCA-LICENSE](studio/ORCA-LICENSE)。第三方组件许可声明见 [licenses](licenses/)。
