<div align="center">

# <img src="web/img/loft.svg" width="40" height="40" align="absmiddle" alt=""> Agent Loft

[![MIT 许可证](https://img.shields.io/github/license/YuZhengYYDS/Agent-Loft?style=flat-square&label=License&color=6366f1)](LICENSE) [![最新发行版](https://img.shields.io/github/v/release/YuZhengYYDS/Agent-Loft?include_prereleases&style=flat-square&label=Release&color=2563eb)](https://github.com/YuZhengYYDS/Agent-Loft/releases/tag/v1.6.5) [![主分支构建与测试状态](https://img.shields.io/github/actions/workflow/status/YuZhengYYDS/Agent-Loft/verify.yml?branch=main&style=flat-square&label=CI)](https://github.com/YuZhengYYDS/Agent-Loft/actions/workflows/verify.yml) [![macOS arm64 与 Windows x64](https://img.shields.io/badge/Platform-macOS%20arm64%20%7C%20Windows%20x64-64748b?style=flat-square)](#download)

**简体中文**　·　[English (EN)](README.en.md)

**面向 macOS 和 Windows 的本机多智能体开发工作台**

在同一窗口管理项目与 Git 工作区、开展智能体对话与终端会话、审查 Git 差异、追踪事项，并在 Bots 群组与像素办公室中并行协作。

[📦 下载 v1.6.5](#download)　 [🆕 v1.6.5 变更与兼容](#whats-new-165)　 [✨ 核心功能](#features)　 [🔐 权限与电脑操控](#permissions)　 [💻 命令行工具](#cli)　 [🛠️ 本机构建](studio/README.md)

</div>

![Agent Loft 开发工作台与像素办公室](studio/preview/workbench.png)

<a id="download"></a>

## 📦 下载

[**Release v1.6.5**](https://github.com/YuZhengYYDS/Agent-Loft/releases/tag/v1.6.5) · 2026 年 12 月 19 日 · [SHA256SUMS.txt 校验文件](https://github.com/YuZhengYYDS/Agent-Loft/releases/download/v1.6.5/SHA256SUMS.txt) · [全部版本](https://github.com/YuZhengYYDS/Agent-Loft/releases)

| 系统 | 处理器 | 发行包 | 校验 |
| --- | --- | --- | --- |
| 🍎 macOS 13.4+ | Apple Silicon (arm64) | [Agent-Loft-1.6.5-macOS-arm64.zip](https://github.com/YuZhengYYDS/Agent-Loft/releases/download/v1.6.5/Agent-Loft-1.6.5-macOS-arm64.zip) | [SHA256SUMS.txt](https://github.com/YuZhengYYDS/Agent-Loft/releases/download/v1.6.5/SHA256SUMS.txt) |

**Windows x64** · 请参考[便携版构建与验证说明](studio/WINDOWS.md)。上表中的 v1.6.4 发行包适用于 macOS。Windows 便携包尚未签名，完整解压后运行 `Agent Loft\Agent Loft.exe`。

> 如需旧版浏览器面板，请前往历史版本 [v1.5.0](https://github.com/YuZhengYYDS/Agent-Loft/releases/tag/v1.5.0)。

<a id="first-launch"></a>

## 🚀 macOS 首次启动与安全校验

Agent Loft v1.6.5 采用本机临时签名（ad-hoc signing），未经过 Apple 公证。首次使用请按以下步骤核验并启动：

1. **先验证官方来源与 SHA-256 校验值**：确认压缩包下载自上方官方 GitHub Release，同时下载 [`SHA256SUMS.txt`](https://github.com/YuZhengYYDS/Agent-Loft/releases/download/v1.6.5/SHA256SUMS.txt)，并在终端计算压缩包校验值与之逐字比对：
   ```bash
   shasum -a 256 Agent-Loft-1.6.5-macOS-arm64.zip
   ```
2. **解压并移入应用程序目录**：确认校验值一致后解压，将 `Agent Loft.app` 拖入 `/Applications`（建议避免放在云同步目录，以免扩展属性影响签名校验）。
3. **通过 macOS 系统界面首次打开**：右键点击 `Agent Loft.app` → 选择 **打开**；若系统提示无法验证开发者，请前往 **系统设置 → 隐私与安全性**，在底部点击 **仍要打开**。

<a id="whats-new-165"></a>

## 🆕 v1.6.5 变更与兼容说明

Agent Loft v1.6.5 全面切换至 `agent-loft` 命名体系，提供**一个发行周期的兼容窗口**（旧别名与旧名称计划在 **v1.7.0** 移除），并完成多项底层隐患修复与界面文案清理：

### 命名切换与 1.6.5 兼容对照

| 类别 | v1.6.5 主名称 | v1.6.5 兼容行为（旧别名计划于 v1.7.0 移除） |
| --- | --- | --- |
| **主命令行入口** | `agent-loft` | 应用包内保留 `bin/orca` 符号链接兼容入口（普通终端能否直接裸用 `orca` 取决于该别名是否已在 `PATH` 中；旧别名计划于 v1.7.0 移除）；Bot/Worker 启动模板改用 `"${AGENT_LOFT_CLI_COMMAND:-agent-loft}"`，仍兼容导出与解析 `ORCA_CLI_COMMAND`。 |
| **8 项内置技能** | `agent-loft-cli`、`agent-loft-computer-use`、`agent-loft-emulator`、`agent-loft-emulator-android`、`agent-loft-jira`、`agent-loft-linear`、`agent-loft-per-workspace-env`、`agent-loft-plugin-authoring` | 保留对应的 `orca-*` 转发壳技能名，在 v1.6.5 期间仍可调用，计划于 v1.7.0 移除。 |
| **内联聊天可视化** | 插件 `agent-loft-native-chat`、技能 `agent-loft-chat-visuals`、指令 `::agent-loft-visual` | 保留 `orca-chat-visuals` 兼容转发壳与 `::orca-visual` 渲染兼容。 |
| **仓库配置与插件清单** | `agent-loft.yaml`、`agent-loft-plugin.json` | 缺失新文件时自动回退读取 `orca.yaml` / `orca-plugin.json`；若新旧文件同时存在，仅使用新文件并输出一次警告。 |
| **深链接与环境变量** | `agent-loft://`、`AGENT_LOFT_*` | 兼容读取 `orca://`；环境变量优先读取 `AGENT_LOFT_*`（显式空值优先），未设置时回退读取 `ORCA_*`。 |
| **上下文与会话标记** | `[Agent Loft: …]`、`<agent_loft_context>`、`agent-loft:items`、`agent_loft_session_id:` | 双向兼容解析旧标记 `[Orca: …]`、`<orca_context>`、`orca:items`、`orca_session_id:`，不改写已有数据库记录。 |

### 默认工作区与项目目录

- **新默认与建议路径**：新建工作区默认目录改为 **`~/agent-loft/workspaces`**；未自定义时，新项目建议放在 **`~/agent-loft/projects`**（若已配置自定义绝对工作区目录，新项目也会建议使用该自定义目录）。
- **已有工作区不搬迁**：升级**不会移动**你现有的任何工作区或文件，已登记的工作区路径保持不变；若你的设置此前保存的正好是旧默认值（`~/orca/workspaces`），升级后仅会将*新建*工作区的默认目标更新为 `~/agent-loft/workspaces`，不会改动旧目录中的已有工作区。

### v1.6.5 隐患修复与文案清理

- **对话解析、助手身份与本机边界修复**：
  - Antigravity 对话解析与折叠逻辑同时识别 `[Agent Loft: …]` 与 `[Orca: …]`；
  - macOS 通知授权状态探测工具（`orca-notification-status`）按 Agent Loft 标识重新编译并签名；
  - 移除 macOS 独立浏览器提供程序对 `/Applications/Orca.app` 的回退查找；
  - 企业托管策略优先读取 Agent Loft Bundle ID（`com.yuzheng.agentloft.studio`）并回退兼容旧 `com.stablyai.orca`，macOS 按键长按偏好（`ApplePressAndHoldEnabled`）按 Agent Loft Bundle ID 写入；
  - 移除移动端配对 CLI 参数与子命令（`pair --mobile`、`serve --mobile-pairing`、`pair mobile`），桌面端配对继续可用（已运行的桌面端或服务用 `agent-loft pair` 生成访问链接，仅在需要无窗口服务时用 `agent-loft serve`）；
  - 过滤 8 个依赖云端 Slack/Webhook 的 Bot 模板（保留 16 个本机模板），并将云端事件触发建议改为本机定时或对话按需触发。
- **多语言目录、报错与帮助文案清理**：
  - 清理全部 11 份语言包（仅更新文案值，不改键名）与内联回退文案，统一采用 `agent-loft` 命令示例、更新 CLI 注册提示（同时说明保留旧 `orca` 别名）、对齐归档钩子警告文案（`agent-loft.yaml`），并中和已下线的 Mobile/Relay/Account 历史条目，同时保留现役桌面端配对文案（`agent-loft pair`）；
  - 同步清理主进程、CLI、Preload 与共享层的非 i18n 报错文案、内联可视化技能说明以及 Bot CLI 目录帮助文本，并收紧残留扫描工具 `studio/tools/check_orca_residue.py` 的校验规则。
- **云端残留清理**：
  - 沿用旧规则的 Bot 对话会在下次规则更新时收到身份说明，明确其运行在 Agent Loft、Orca 为旧名；
  - 本版本关闭遥测，正式版不生成诊断包，也不能上传或远程删除；设置里「发送给支持」等按钮已隐藏，隐私页改为显示已停用，普通本机日志照常保留；
  - 技能里已停用云功能的参考（如 Slack 卡片）不再提供；
  - 已删除未启用的云端技能分享代码。

<a id="features"></a>

## ✨ 核心功能

- **📁 项目与工作区（Git Worktrees）**　添加本地文件夹或 Git 仓库，为不同任务创建独立工作区，在同一仓库上并行推进而不互相覆盖改动。
- **💬 智能体对话与集成终端**　在工作区内直接开启智能体对话或集成终端，复用你本机已安装并登录的命令行工具。
- **🏢 像素办公室**　点击窗口左上角标题栏的 **像素办公室** 按钮（紧凑或仅图标模式下显示为 Agent Loft 图标，悬停提示为 `Agent Loft · 像素办公室`，可右键切换「只显示办公室图标」/「显示办公室名称」），通过 Codex、Antigravity 和 Claude Code 工位实时查看工作台会话状态，发起新对话、打开终端或直接回到对应工作区。
- **🔍 Git 差异与源代码控制**　在 Git 工作区中，点击右侧栏的 **源代码控制** 图标，或按 `Ctrl+Shift+G`（Windows）或 `⌘⇧G`（macOS），即可在同一窗口查看文件改动、暂存区与提交历史，审查智能体修改无需切换工具。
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
3. **审查与追踪**：在 Git 工作区按 `Ctrl+Shift+G`（Windows）或 `⌘⇧G`（macOS）打开右侧栏 **源代码控制** 查看文件差异，在 **事项** 中整理待办与进展，或创建 **Bots 群组** 让多名成员协作。

<details>
<summary>🤖 如何创建 Bots 群组协作</summary>

1. 在侧栏 **Bots** 下创建至少两个不同名称的本机 Bot，并分别为其配置可用的模型与登录状态。
2. 点击 **Bots → ＋ → 新建群组**，选择参与成员并创建。
3. 在群组中输入 `@名字` 指定先发言的成员，或使用 `@everyone` 邀请全部成员回答；成员在回复中用 `@` 点名其他成员时，对方可接着回复。

</details>

<a id="permissions"></a>

## 🔐 权限与电脑操控

Windows 用户请参阅[配置和更新](studio/WINDOWS.md#配置和更新)。以下系统权限和钥匙串说明适用于 macOS。

按需在 macOS **系统设置 → 隐私与安全性** 核对当前安装的权限。只读取辅助功能树时可使用 `--no-screenshot`，无需录屏。

| macOS 权限 | 系统设置中的对应应用 | 用途 |
| --- | --- | --- |
| **辅助功能（Accessibility）** | **`Agent Loft Computer Use`** | 允许执行窗口交互与键鼠操作 |
| **录屏与系统录音（Screen & System Audio Recording）** | **`Agent Loft`** | 允许捕获屏幕内容以感知当前界面状态 |

> [!IMPORTANT]
> - **区分系统权限与内部连接故障**：遇到 `computer-use agent peer is not authorized` 或 token 错误时，请核对当前运行的应用版本、路径和辅助进程。此类错误无法证明系统权限缺失。
> - **升级后可能需重新授权录屏与系统录音**：录屏与系统录音绑定主应用 `Agent Loft` 的临时签名，升级后可能需要重新授权（截图时 macOS 检查的是 `Agent Loft`，而非电脑操控助手）。辅助功能由固定的 1.6.1 助手 `Agent Loft Computer Use` 持有，升级后通常可沿用，以实际系统授权为准。升级替换应用后，请按 `⌘Q` 完全退出，再从访达手动打开新版，不要使用应用内重启或让旧版自动重新打开（否则 macOS 可能仍按被替换的旧版核对权限）。
> - **请勿反复重置系统权限**：不建议将反复删除或重置 macOS TCC / 系统隐私权限条目作为常规排障操作；仅在下方录屏与系统录音情形下执行一次。
> - **后台文本光标已知限制**：在后台文本区域单击不一定能移动输入光标；需要替换整个词时，请先双击选中并确认后再输入。

<details>
<summary>🖥️ 升级后「录屏与系统录音」仍为开启但截图失败</summary>

以下步骤已在维护者本机验证：

1. 退出 Agent Loft，在终端运行（无需 sudo，仅清除主应用 `Agent Loft` 的录屏与系统录音授权）：
   ```bash
   /usr/bin/tccutil reset ScreenCapture com.yuzheng.agentloft.studio
   ```
2. 前往 **系统设置 → 隐私与安全性 → 录屏与系统录音**，点击 **＋** 重新添加 `Agent Loft.app`。
3. 重新打开 Agent Loft。

</details>

### 🔑 本机凭据密钥与钥匙串

自 v1.6.3 起，Agent Loft 将自身的新凭据保存在本机加密存储中；仅在首次迁移旧凭据或显式重试时，macOS 仍可能请求访问旧的「Agent Loft Safe Storage」钥匙串条目。

- **本机密钥**：每个数据目录生成一把随机 256 位密钥，默认位于 `~/Library/Application Support/Agent Loft/.loft-vault/key`（目录权限 700，文件权限 600）；凭据值使用 AES-256-GCM 加密。
- **同用户可读**：以同一用户身份运行的其他进程可以读取该密钥。
- **一并备份**：请将 `.loft-vault` 密钥与数据一起备份；若密钥缺失，请先恢复与数据匹配的密钥备份再重试，仅重新输入凭据无法解密原加密数据。
- **回退限制**：回退到 v1.6.2 无法读取 v1.6.3 及之后版本保存的凭据。请勿删除钥匙串中旧的「Agent Loft Safe Storage」条目。
- **用量统计（macOS）**：Claude 用量查询跳过其 macOS 钥匙串，但在开启 OAuth 用量查询且存在可用文件凭据时，自动或手动刷新仍可查询用量；Cursor 可复用已有授权缓存或文件凭据，Antigravity 在适用条件下可使用文件凭据；需要额外授权访问钥匙串时，请手动刷新 Cursor 用量或读取当前 Antigravity 账号。相关的手动授权用量提示（及更新提示）现已支持简体中文、繁体中文与英文。

<details>
<summary>⬆️ 从保存过凭据的旧版本升级</summary>

1. 首次启动时，应用以只读方式读取一次旧钥匙串条目，重新加密凭据并保留原文件备份；macOS 可能请求一次钥匙串访问。
2. 若访问被拒绝或迁移失败，原数据保持不变，临时会话中的改动不会合并回原数据；正式默认配置目录的主窗口会显示固定简体中文提示及 **「重试迁移」**、**「退出」** 按钮（若缺失密钥，请先恢复原备份再重试）。点 **「重试迁移」** 会退出并自动重启以重试迁移，也可作为备用在终端手动执行：
   ```bash
   open -a "/Applications/Agent Loft.app" --args --retry-loft-credentials
   ```
3. 全新安装以及完成迁移后的常规升级无需读取旧的「Agent Loft Safe Storage」钥匙串条目；第三方账号或工具授权另计。

</details>

<a id="cli"></a>

## 💻 命令行工具（`agent-loft`）

桌面应用内置主命令行入口 `agent-loft`，并在应用包内保留 `bin/orca` 兼容入口（普通终端能否直接裸用 `orca` 取决于该别名是否已在 `PATH` 中；旧别名计划在 v1.7.0 移除）。你可以在 Agent Loft 的 **设置** 中将 `agent-loft` 安装到 `PATH`，或直接调用应用包内路径：

```powershell
# Windows x64
.\resources\bin\agent-loft.exe --version
```

```bash
"/Applications/Agent Loft.app/Contents/Resources/bin/agent-loft" --version
```

安装到 `PATH` 后，常用命令示例：

```bash
agent-loft --version
agent-loft --help
agent-loft open .
agent-loft skills get agent-loft-cli
```

<details>
<summary>📋 查看更多 agent-loft 命令行用法与兼容说明</summary>

- 使用 `agent-loft <子命令> --help` 查看工作区（`worktree`）、终端（`terminal`）、Bots（`bot`）、自动化（`automations`）、技能（`skills`）及本地插件（`plugin`）等子命令参数。
- 已运行的桌面端（或服务）用 `agent-loft pair` 生成桌面端配对访问链接，仅在需要无窗口服务时用 `agent-loft serve`（移动端配对选项已移除）。未固定绑定时，首次网络配对可能将监听范围从仅回环扩大，请只向可信设备提供访问链接。
- 在 v1.6.5 兼容期内，应用包内仍保留 `bin/orca` 兼容入口（普通终端能否直接裸用 `orca` 取决于该别名是否已在 `PATH` 中），且旧技能名（如 `orca-cli`、`orca-chat-visuals` 等 9 项 `orca-*` 技能）仍可继续使用，计划于 **v1.7.0** 移除；建议尽快迁移至 `agent-loft` 与 `agent-loft-*`。
- 命令行直接与本机运行的 Agent Loft 工作台交互，无需额外云端账号或中继服务。

</details>

<a id="privacy"></a>

## 🛡️ 本地优先与数据隐私

- **纯本机运行**：Agent Loft v1.6.5 为本地优先桌面工作台，不需要云端账号、不启用遥测，也不包含移动端同步或云中继。
- **版本检查的网络边界**：默认配置下，Windows x64 版仅在手动点击「检查更新」时查询公开的 GitHub 发行列表，正式 macOS 桌面版还会定期检查（见下方「版本检查与手动更新」）；请求不带令牌、Cookie 或用户信息，但 GitHub 能看到你的网络 IP。
- **本机配置目录**：Windows 保存在 `%APPDATA%\Agent Loft`，macOS 保存在 `~/Library/Application Support/Agent Loft/`。
- **模型与凭据边界**：各智能体命令行工具使用你本机各自的登录凭据与额度，执行任务时可能将提示词和相关项目文件发送给对应的模型服务商；发起会话前请留意敏感内容。

### 🔄 版本检查与手动更新

- **仅提示，不自动安装**：Agent Loft 不会自动下载、安装或重启更新，仍需手动前往 GitHub 下载并替换安装。
- **检查频率与手动入口**：正式 macOS 桌面版在默认配置目录下自动检查 GitHub 发行列表（含预发布版，忽略草稿）最多每天一次（每 24 小时）；也可通过菜单栏 **Agent Loft → 检查更新...**、侧栏 **帮助 → 检查更新** 或 **设置 → Agent Loft 更新 → 检查更新** 手动触发（受短暂冷却限制）。
- **提醒与打开方式**：在已检查的列表中发现更高版本时，侧栏和 **设置 → Agent Loft 更新** 会显示新版提示；侧栏提示可按版本关闭（「不再提醒此版本」），且仅在用户点击提示时才会用浏览器打开对应的固定 GitHub Release 页面。
- **静默失败与分页边界**：网络异常、超时（10 秒）或发行列表超过单次检查上限（最多 5 页、每页最多 30 条、总计 4 MiB）时均静默结束，不会弹出报错卡片，也不保证每次都能发现新版。

<a id="build"></a>

## 🛠️ 本机构建与测试

Windows x64 请参阅[便携版构建说明](studio/WINDOWS.md)。完整的 macOS 本机构建流程、补丁管线与依赖要求请见 [studio/README.md](studio/README.md)。

<details>
<summary>🔧 常用构建与验证命令</summary>

```bash
# 本机构建 macOS 桌面应用（需 macOS 13.4+ Apple Silicon、Xcode 命令行工具、Python 3.9+、Node.js 24、pnpm 12.18.0、Git、curl、tar）
# HELPERS 指向从公开的 v1.6.1–v1.6.4 发行包解压出的 Agent Loft.app（提供已验证的 1.6.1 助手）。离线命令见 studio/README.md。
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
