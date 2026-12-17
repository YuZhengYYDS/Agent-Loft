<div align="center">

# <img src="web/img/loft.svg" width="40" height="40" align="absmiddle" alt=""> Agent Loft

[![MIT 许可证](https://img.shields.io/github/license/YuZhengYYDS/Agent-Loft?style=flat-square&label=License&color=6366f1)](LICENSE) [![最新发行版](https://img.shields.io/github/v/release/YuZhengYYDS/Agent-Loft?style=flat-square&label=Release&color=2563eb)](https://github.com/YuZhengYYDS/Agent-Loft/releases/latest) [![主分支构建与测试状态](https://img.shields.io/github/actions/workflow/status/YuZhengYYDS/Agent-Loft/verify.yml?branch=main&style=flat-square&label=CI)](https://github.com/YuZhengYYDS/Agent-Loft/actions/workflows/verify.yml) [![下载 macOS 和 Windows 版](https://img.shields.io/badge/Platform-macOS%20%7C%20Windows-64748b?style=flat-square)](#下载)

**简体中文**　·　[English (EN)](README.en.md)

**一个开发工作台，三个像素工位**

添加项目，打开智能体对话或终端，在同一窗口查看 Git 差异。点像素工位回到会话，或在 Bots 群组里让成员互相提问。

[🛠️ 开发工作台 · macOS 源码预览](studio/README.md)　 [💬 Bot 群组](studio/README.md#让-bots-一起讨论)　 [📦 v1.5.0 旧版下载](#下载)

</div>

![Agent Loft 开发工作台中的像素办公室](studio/preview/workbench.png)

> 以下下载和使用说明适用于 v1.5.0。上图中的新版直接进入开发工作台，可按[构建说明](studio/README.md#本机构建)在 Mac 上运行。

## 下载

[**Release v1.5.0**](https://github.com/YuZhengYYDS/Agent-Loft/releases/tag/v1.5.0) · 2026 年 12 月 16 日 · [SHA-256 校验值](https://github.com/YuZhengYYDS/Agent-Loft/releases/download/v1.5.0/SHA256SUMS.txt) · [全部版本](https://github.com/YuZhengYYDS/Agent-Loft/releases)

| 系统 | 处理器 | 下载 |
| --- | --- | --- |
| 🪟 Windows 10 / 11 | Intel 或 AMD | [Windows x64 便携版 ZIP](https://github.com/YuZhengYYDS/Agent-Loft/releases/download/v1.5.0/Agent-Loft-1.5.0-Windows-x64.zip) |
| 🍎 macOS 13+ | Apple 芯片 | [macOS ARM64 ZIP](https://github.com/YuZhengYYDS/Agent-Loft/releases/download/v1.5.0/Agent-Loft-1.5.0-macOS-arm64.zip) |
| 🍎 macOS 13+ | Intel | [macOS x86_64 ZIP](https://github.com/YuZhengYYDS/Agent-Loft/releases/download/v1.5.0/Agent-Loft-1.5.0-macOS-x86_64.zip) |
| 🧩 源码 | 跨平台 | [源码 ZIP](https://github.com/YuZhengYYDS/Agent-Loft/archive/refs/tags/v1.5.0.zip) |

🪟 **Windows**　完整解压后双击 `Start.cmd`，在浏览器中打开面板。便携版内置 Python。请保留整个目录，可为启动脚本创建桌面快捷方式。

🍎 **macOS**　在苹果菜单 →「关于本机」查看芯片。M 系列选 ARM64，Intel 选 x86_64。解压后打开 `Agent Loft.app`。

<details>
<summary>🐍 Mac 需要 Python 3.9+，查看安装和签名说明</summary>

桌面版使用 `/usr/bin/python3`，可通过 Xcode 命令行工具安装。应用采用本地签名，未经 Apple 公证。若 macOS 拦截下载的应用，可[从源码运行](#从源码运行)或[在本机编译](#开发与打包)。

</details>

<details>
<summary>📂 从旧版升级并保留记录</summary>

等任务结束，在「连接与设置」点「停止本机服务」，再退出旧版。将新版解压到独立目录，沿用原数据目录即可保留任务历史和模型偏好。启动后在设置里核对 `Agent Loft v1.5.0 · 构建 9`。

</details>

## 第一次派活

先安装并登录要用的命令行工具。点击成员名可查看工具文档。默认由 Codex 统筹，Antigravity 和 Claude Code 并行执行。下面以核对 README 为例。

<div align="center">
<table>
<tr>
  <td align="center" width="240">
    <a href="https://developers.openai.com/codex/cli/"><img src="web/img/codex.svg" width="48" height="48" alt=""><br><strong>Codex</strong></a><br>
    <code>codex</code><br>分派任务、验收结果
  </td>
  <td align="center" width="240">
    <a href="https://antigravity.google/docs/cli/headless/"><img src="web/img/agy.svg" width="48" height="48" alt=""><br><strong>Antigravity</strong></a><br>
    <code>agy</code><br>核对安装依赖
  </td>
  <td align="center" width="240">
    <a href="https://code.claude.com/docs/en/cli-reference"><img src="web/img/claude.svg" width="48" height="48" alt=""><br><strong>Claude Code</strong></a><br>
    <code>claude</code><br>检查启动入口
  </td>
</tr>
</table>
</div>

1. **连接成员**　在终端确认各工具能回复，再点左下角的「我」→「重新检测」。在「分工设置」选一位统筹和一到两位执行成员，点「保存分工」。只装了一个工具时，可用「私聊」或在消息开头 `@` 这位成员。
2. **选项目**　点右上角的文件夹，选一个有 README 的项目，点「使用此目录」。首次启动时，默认工作区 `~/AgentLoft-Workspace` 是空目录。
3. **发任务**　在「团队协作」把「允许编辑」切换为「仅分析」。想体验多轮协作，可以先[设置 Loop](#loop)。输入下面的目标，按 `⌘ Enter`（Mac）或 `Ctrl Enter`（Windows）。

> 核对 README 里的安装与启动步骤，列出需要修正的命令。

### 两个视图，一组任务

![团队聊天示例。Codex 拆分目标，Antigravity 核对依赖，Claude Code 检查启动入口。](preview/chat.png)

- **💬 团队聊天**　查看成员报告和统筹汇总，追问某条回复，用 `⌘ K` 或 `Ctrl K` 搜索任务，或导出 Markdown。
- **🏢 像素办公室**　点工位看分工或私聊。点「任务动态」里的步骤可回到对应的聊天记录。

> [!IMPORTANT]
> 「仅分析」覆盖本次任务的所有轮次。发送后，输入框恢复「允许编辑」。默认所有成员都可编辑所选项目，实际权限由命令行工具和操作系统决定。编辑前先保存工作，并给成员分配不同的文件。

## Loop

团队默认只跑一轮。开启 **Loop** 后，**轮次不限**。每轮结束时，统筹会决定继续分派、交付结果，或说明任务为何受阻。 私聊和 `@` 单独指派始终只执行一次。

**发送前**，在团队频道点输入框右上角的 **Loop**，打开「启用 Loop」，选填「本次验收标准」，再点「保存设置」。留空时，统筹按任务目标验收。如果上面的任务已经发出，重新选「仅分析」再发一次。

> 分别核对 macOS 和 Windows 的启动命令，每项附文件路径和行号。

示例项目 `garden-demo` 第一轮只核对了 macOS。Codex 在第二轮安排补查 Windows，汇总时指出 README 第 24 行应把 `start.bat` 改为 `Start.cmd`。

| 设定验收标准 | 查看第二轮结果 |
| :---: | :---: |
| ![Loop 已开启，统筹按 macOS 和 Windows 两项标准自动验收](preview/loop.png) | ![第二轮补查 Windows 启动入口，Codex 汇总两轮结果](preview/report.png) |

- **分派前确认**　默认由统筹自动派活。要逐轮调整，勾选「每轮分派前由我确认和修改分工」，每轮点「检查并分派」→「确认分派」。
- **查看结果**　两个视图都显示当前轮次。在聊天里展开任一轮可查看分工和报告，也可一次导出全部轮次。
- **下次使用**　窗口记住 Loop 和确认选项。验收标准只用于当前频道、当前项目的下一条团队任务，刷新页面会清空未发送的标准。

## 进度与停止任务

**每轮都会消耗模型额度。关闭窗口后任务仍会运行。** 要结束当前任务，点聊天中的「停止任务」或任务动态里的「停止循环」。关闭 Loop 开关只影响后续任务。已交付的报告和已写入的文件都会保留。

| 面板显示 | 接下来怎么做 |
| --- | --- |
| 距上次进展 | 这一步已连续 20 秒没有新动态，任务仍在运行。可以继续等或停止任务。 |
| 部分完成 2/3 | 默认三人团队已交付两份报告。分派本身不计入报告数。展开失败步骤查看原因。 |
| 任务受阻 | 统筹已结束循环。在同一频道和项目补充信息，下一条消息默认会带上之前的上下文。 |
| 正在停止 | 等当前进程退出。系统忽略迟到的回复，停止后续重试和汇总。排队任务立即取消。 |

### 成员中断时怎么办

统筹会尝试接手未完成的工作并复核结果。如果 Antigravity 失败，在它的消息下点「单独重试 Antigravity」，选好本次使用的模型，再点「确认重试」。其他成员已交付的报告会保留，统筹重新汇总。要重试所有未完成步骤，点「重试未完成部分」。Loop 从当前轮继续。

重试期间可「导出已有报告」，完成后可对照新旧汇总并一起导出。统筹执行失败或没有给出明确的循环结论时，分派停止，已有报告保留。

<details>
<summary>🔐 工具拒绝了文件访问或终端命令</summary>

分派或「仅分析」步骤遇到可识别的审批拒绝时，系统会自动用纯文本重试一次。编辑步骤被拒绝时会标记为失败。在聊天里输入「我批准了」可以打开分工检查或重试对话框，无法授权终端命令。

给 Antigravity 指定项目目录和具体文件，例如「核对 `README.md` 和 `native/Info.plist` 的版本号」。面板会区分文件权限和命令权限。即使允许编辑，工具也可能限制读取 Git 内部文件。

</details>

## 按成员选择模型

点输入框旁的「模型」，或点工位 →「选择模型」。为要调整的成员选择模型，点「保存选择」。统筹用同一模型分派和汇总，其他成员沿用各自的设置。选「跟随工具默认」可恢复该成员的命令行默认模型。

- **找不到模型**　点「刷新列表」或「手动输入模型 ID」。可用模型取决于账号权限和工具版本。
- **只换这一次**　追问或重试时可临时换模型，也可[从终端分派任务](#从终端分派任务)时用 `--model` 指定。换模型追问会新建会话，并附上之前的回复。
- **查看当前选择**　聊天、任务动态和导出的报告会标出指定模型。连接同一本机服务的桌面版和网页共享模型偏好，从下一条新任务开始生效。

## 从源码运行

后端只用 Python 标准库。macOS 需要 Python 3.9+，Windows 需要 Python 3.10+。下载源码 ZIP 的用户可直接在解压后的项目目录执行启动命令。

```sh
git clone https://github.com/YuZhengYYDS/Agent-Loft.git
cd Agent-Loft
python3 -B launch.py
```

Windows 可双击 `Start.cmd` 或运行 `py -3 -B launch.py`。启动器默认打开[本机面板](http://127.0.0.1:47831/)。加 `--no-open` 可只启动服务。

### 从终端分派任务

先启动 Agent Loft，再在源码目录或 Windows 便携版目录运行 `relay`。Mac 应用用户从源码目录调用脚本。Windows 便携版可把 `python3` 换成 `.\runtime\python.exe`。下例用 `--cwd .` 检查当前目录，检查其他项目时换成项目路径。

```sh
python3 relay run "核对 README 里的启动命令" --cwd . --plan --loop --criteria "每条命令注明入口文件和行号" --wait
```

| 参数 | 作用 |
| --- | --- |
| `--agents codex,agy,claude` | 第一位负责统筹。只写一个成员名可单独执行，此时不能使用 `--loop`。 |
| `--model claude=sonnet` | 临时指定模型。可为不同成员分别传入一次，其他成员沿用已保存的选择。 |
| `--plan` | 本次任务仅分析。默认允许编辑。 |
| `--loop`、`--criteria` | 开启循环，可选填最多 1000 字的验收标准。 |
| `--review` | 每轮分派前等待你在面板确认。 |
| `--wait` | 等到任务结束、受阻或需要确认时返回。 |

用 `python3 relay list` 找到任务 ID，再用 `python3 relay show TASK_ID` 查看报告。`Ctrl+C` 只退出客户端。要停止任务，运行 `python3 relay stop TASK_ID`。

## 数据与权限

本机服务只监听 `127.0.0.1`。同一台电脑上的其他进程也能访问接口，适合在可信的单用户电脑上使用。命令行工具使用你的账号和额度，可能将任务和相关项目内容发给各自的模型服务商。派活前先检查敏感内容。

- **本机记录**　任务、项目路径、报告、会话 ID 和模型偏好以明文保存在 Mac 的 `~/Library/Application Support/RelayDesk/` 或 Windows 的 `%LOCALAPPDATA%\AgentLoft`。删除任务后，工具自己的历史和项目改动仍会保留。Windows 异常退出时，临时目录可能残留 Antigravity 诊断日志。
- **窗口偏好**　频道和分工设置保存在当前浏览器或桌面窗口。
- **编辑器会话**　可把草稿预填到 VS Code 的 Claude Code 扩展或 Antigravity，在对应应用里确认发送。后续对话留在编辑器里，办公室只跟踪从 Agent Loft 发起的任务。

<details>
<summary>⏱️ 进度刷新与保存</summary>

聊天将约 120 毫秒内的进展合并追加到对应步骤，翻看旧报告时保留阅读位置。切回窗口后面板同步最新进展。本机服务约每半秒批量保存普通进度，状态、告警、会话 ID 和报告立即保存。异常退出可能丢失最近一批普通进度。

</details>

### 本机配置

启动前设置环境变量。要更改运行中的配置，等任务结束，在「连接与设置」点「停止本机服务」，再用新配置启动。

| 变量 | 用途 |
| --- | --- |
| `RELAY_WORKSPACE` | 指定已有目录作为默认工作区 |
| `RELAY_PORT` | 更改本机端口，默认 `47831` |
| `RELAY_DATA` | 指定任务记录和模型偏好的保存目录 |
| `RELAY_CODEX_BIN`、`RELAY_AGY_BIN`、`RELAY_CLAUDE_BIN` | 指定命令行工具的绝对路径。Windows 需要原生 `.exe`，不支持 `.cmd` 或 `.bat` 包装脚本 |

## 开发与打包

| 操作 | 命令 |
| --- | --- |
| 后端测试 | `python3 -B -m unittest discover -s tests` |
| 界面测试 | `node --test tests/test_ui.js` |
| 导出办公室预览 | `python3 tools/render-office.py`，英文名牌加 `--lang en` |
| 构建 Windows 便携版 | `python3 tools/package.py windows` |
| 构建 Mac 通用应用 | `bash native/build.sh` |
| 生成三个 ZIP 和校验文件 | `python3 tools/package.py all`，输出到 `dist/` |

测试使用模拟成员，界面测试需要 Node.js。预览图需要 Chrome 或 Chromium，可用 `CHROME` 指定路径。Windows 打包时会下载并核对 [CPython 3.14.11 嵌入包](https://www.python.org/downloads/release/python-31411/) 的 SHA-256。构建 Mac 应用和全部发行包需要安装 Xcode 命令行工具的 Mac。

## 许可证

Agent Loft 是独立项目，按 [MIT 许可证](LICENSE) 开源。桌面工作台基于 Orca（MIT，© Lovecast Inc.），上游许可声明见 [studio/ORCA-LICENSE](studio/ORCA-LICENSE)。Lucide、Marked 和 DOMPurify 的声明见 [licenses](licenses/)，Windows 便携版中的 Python 许可见 `runtime/LICENSE.txt`。
