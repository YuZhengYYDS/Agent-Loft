<div align="center">

<img src="web/img/loft.svg" width="60" alt="">

# Agent Loft

[![MIT 许可证](https://img.shields.io/github/license/YuZhengYYDS/Agent-Loft?style=flat-square&label=License&color=6366f1)](LICENSE)
[![最新发行版](https://img.shields.io/github/v/release/YuZhengYYDS/Agent-Loft?style=flat-square&label=Release&color=2563eb)](https://github.com/YuZhengYYDS/Agent-Loft/releases/latest)
[![主分支构建与测试状态](https://img.shields.io/github/actions/workflow/status/YuZhengYYDS/Agent-Loft/verify.yml?branch=main&style=flat-square&label=CI)](https://github.com/YuZhengYYDS/Agent-Loft/actions/workflows/verify.yml)
[![下载 macOS 和 Windows 版](https://img.shields.io/badge/Platform-macOS%20%7C%20Windows-64748b?style=flat-square)](#下载)

**简体中文**　·　[English (EN)](README.en.md)

**一间给 Codex、Antigravity 和 Claude Code 的像素办公室**

在团队聊天里交代目标，在办公室看分工和进度。默认由 Codex 拆解任务，两位成员并行执行，再由 Codex 汇总结果。开启 Loop 后，统筹会根据结果继续分派，直到目标达成或遇到阻碍。

[下载 v1.5.0](#下载) · [新版 Loop](#loop) · [进度与停止](#进度与停止任务) · [选择模型](#按成员选择模型) · [第一次派活](#第一次派活) · [从源码运行](#从源码运行) · [全部版本](https://github.com/YuZhengYYDS/Agent-Loft/releases)

</div>

![像素办公室演示画面，左侧 Antigravity 在调研，中间 Codex 负责统筹，右侧 Claude Code 在编写代码。](preview/office.png)

## 下载

[**Release v1.5.0**](https://github.com/YuZhengYYDS/Agent-Loft/releases/tag/v1.5.0) · 2026 年 12 月 16 日 · [SHA-256 校验值](https://github.com/YuZhengYYDS/Agent-Loft/releases/download/v1.5.0/SHA256SUMS.txt)

| 系统 | 处理器 | 下载 | 启动方式 |
| --- | --- | --- | --- |
| Windows 10 / 11 | Intel 或 AMD · x64 | [Windows 便携版 ZIP](https://github.com/YuZhengYYDS/Agent-Loft/releases/download/v1.5.0/Agent-Loft-1.5.0-Windows-x64.zip) | 完整解压，双击 `Start.cmd`，在默认浏览器打开 |
| macOS 13+ | Apple 芯片 · M 系列 | [Mac 版 ZIP · arm64](https://github.com/YuZhengYYDS/Agent-Loft/releases/download/v1.5.0/Agent-Loft-1.5.0-macOS-arm64.zip) | 解压后打开 `Agent Loft.app` 独立窗口 |
| macOS 13+ | Intel · x86_64 | [Mac 版 ZIP · Intel](https://github.com/YuZhengYYDS/Agent-Loft/releases/download/v1.5.0/Agent-Loft-1.5.0-macOS-x86_64.zip) | 解压后打开 `Agent Loft.app` 独立窗口 |
| 源码 | 跨平台 | [v1.5.0 源码 ZIP](https://github.com/YuZhengYYDS/Agent-Loft/archive/refs/tags/v1.5.0.zip) | [用 Python 启动本机服务](#从源码运行) |

**Windows** 便携版内置 Python，无需额外安装 Python。请保留整个解压目录，在桌面创建 `Start.cmd` 的快捷方式即可。

**Mac** 可在苹果菜单的「关于本机」查看芯片。独立窗口需要可用的 `/usr/bin/python3`（3.9+，可通过 Xcode 命令行工具安装）。应用使用本地签名，未经 Apple 公证，系统可能拦截下载的应用。也可以按下方说明从源码运行或在本机编译。

两个平台都需要自行安装并登录想使用的 Agent。下载包不包含这些工具、账号或模型额度。

**从旧版升级**　等任务结束后，在「连接与设置」中点「停止本机服务」，再退出旧版。将新版解压到独立目录并启动，确认设置显示 `Agent Loft v1.5.0 · 构建 9`。沿用原数据目录即可保留任务历史和模型偏好。

## Loop

**v1.5.0 新增持续分派，默认关闭。** 开启后，团队任务不限轮次。每轮成员并行执行，统筹核对报告和验收标准，决定继续分派剩余工作、提交最终结果，或说明阻碍。私聊和 `@` 单独指派仍只执行一次。

1. 在团队频道点输入框右上角的 **Loop**，打开「启用 Loop」。也可以在「分工设置」中开启。
2. 选填「本次验收标准」，例如「所有测试通过，报告附上测试命令和结果」。留空则按任务目标验收。开关会保留，验收标准只用于当前频道和项目的下一条团队任务。
3. 要让统筹自动继续，**不要勾选「每轮分派前由我确认和修改分工」**。如果想逐轮调整分工，就勾选此项。保存设置后发送任务。

团队聊天和像素办公室都会显示当前轮次。在聊天中展开之前的轮次可查看分工和报告，也可将各轮报告一起导出为 Markdown。统筹执行失败或未给出明确结论时，系统会停止分派并保留已有报告。

> [!NOTE]
> 每轮都会消耗模型额度，关闭窗口后任务仍会运行。要结束当前循环，点聊天中的 **停止任务** 或任务动态里的 **停止循环**。关闭 Loop 开关只影响后续任务。

## 进度与停止任务

- **查看进度**　面板将约 120 毫秒内连续收到的进展合并刷新。翻看之前的报告时，新进展会追加到对应步骤，避免把你拉回聊天底部。切回窗口时会同步最新记录。
- **判断等待时间**　运行中的步骤连续 20 秒没有新进展时，聊天中会显示「距上次进展」和等待时长。任务仍在运行。
- **停止任务**　排队中的任务会立即取消。运行中的任务收到停止请求后会显示「正在停止」，忽略随后到达的回复，并阻止后续自动重试和汇总。已交付的报告会保留，已写入的文件不会自动回滚。
- **保存记录**　本机服务约每半秒集中保存一次普通进度，减少重复写入。任务状态、告警、会话 ID 和交付结果会立即保存。若服务意外退出，最近一批普通进度可能丢失。

## 按成员选择模型

你可以为 Codex、Antigravity 和 Claude Code 分别指定模型。也可以只改一位成员，其他成员继续使用各自工具的默认模型。

1. 在团队聊天或像素办公室的输入框旁点 **模型**，也可以点击工位，再点 **选择模型**。
2. 从各成员的下拉列表中选择模型。点 **刷新列表** 可重新查询已登录的命令行工具。如果列表里没有需要的模型，选 **手动输入模型 ID**。实际可用范围取决于账号权限和工具版本。
3. 点 **保存选择**。桌面版与连接到同一本机服务的网页共用这份偏好，从下一条新任务开始生效。要恢复某位成员的默认模型，选 **跟随工具默认** 并保存。

统筹分派和汇总时沿用同一选择。聊天记录、任务动态和导出的 Markdown 会显示指定的模型。**追问** 或 **重试** 时可临时换模型，不改变已保存的偏好。换模型追问会新建会话并附上之前的回复。

也可以[从终端分派任务](#从终端分派任务)，用 `--model` 只为本次任务指定模型。Agent Loft 不会修改编辑器或命令行工具的全局设置。

## 第一次派活

1. **连接成员。** 先在终端里确认需要的工具可以正常对话。打开 Agent Loft，点击左下角「我」重新检测。只装了一位成员时，可以先用私聊。
2. **选项目。** 点击右上角的文件夹，选择本次任务的工作目录。初次启动会在个人主目录下创建空的 `AgentLoft-Workspace`。
3. **检查分工。** 进入「分工设置」，选择统筹和执行成员，勾选「每轮分派前由我确认和修改分工」。第一次试用建议切换到「仅分析」。
4. **发出目标。** 在「团队协作」粘贴下面这条消息，按 Mac 的 ⌘ Enter 或 Windows 的 Ctrl Enter。点「检查并分派」查看或调整分工，然后点「确认分派」。

> 检查这个项目的首次使用体验。请 Antigravity 对照目录和 README 找出漏写的步骤，请 Claude Code 检查启动脚本和测试。最后由 Codex 按影响程度列出前三个问题，附文件位置和验证方法。

| 成员 | 本机命令 | 默认职责 |
| --- | --- | --- |
| [Codex CLI](https://developers.openai.com/codex/cli/) | `codex` | 拆解目标，分派任务，核对报告并汇总 |
| [Antigravity CLI](https://antigravity.google/docs/cli/headless/) | `agy` | 执行独立分工，回传进度和结果 |
| [Claude Code](https://code.claude.com/docs/en/cli-reference) | `claude` | 与另一位成员同时开工，独立交付 |

### 两个视图，一组任务

- **团队聊天**支持频道、私聊和 `@` 单独指派。点击某条回复可追问，按 ⌘ K 或 Ctrl K 搜索记录，完成后可导出 Markdown。
- **像素办公室**会随任务状态更新。点击工位可看分工或发起私聊，点击任务动态可回到原消息。上图是从应用动画中导出的演示帧。
- **编辑器联动**可以把草稿送到 VS Code 的 Claude Code 扩展或 Antigravity。请在对应应用里确认并发送。办公室只展示从 Agent Loft 发起的任务，已有编辑器会话保持独立。

> [!IMPORTANT]
> 默认允许所有参与成员编辑所选目录。请先保存重要改动，避免让两位成员写同一文件。停止任务不会自动回滚。需要只读建议时，请在发送前选择「仅分析」。各工具和操作系统仍可拒绝操作。

### 成员中断时怎么办

关闭 Loop 时，默认三人团队通常交付三份报告。假如 Antigravity 中断，Claude Code 和统筹都已交付，面板会显示 **部分完成 2/3**。任务分派不计入报告数。开启 Loop 时，统筹可以接手缺失的工作，核对结果后再决定是否继续。

1. 打开失败成员的消息，点 **单独重试 Antigravity**。在「本次重试的模型」里沿用原模型或换一个，再点 **确认重试**。Claude Code 的报告会保留，统筹会用新的结果重新汇总。要处理所有失败步骤，可以选 **重试未完成部分**。
2. 重试期间可选择 **导出已有报告**。新的汇总完成后，可以查看旧版汇总，也可以将各版本一起导出为 Markdown。报告历史不会回滚文件。
3. 只有分派和「仅分析」步骤遇到可识别的工具审批拒绝时，才会尝试一次纯文本重试。编辑任务受阻会保留失败状态。聊天里输入「我批准了」只能打开分工检查或重试确认，不能授权终端命令。

**给 Antigravity 派活**　选择具体的项目文件夹，并在分工里给出已知文件。例如「核对 README.md 和 native/Info.plist 的版本号，注明无法验证的部分」。面板会分别提示文件读写和命令权限问题。工作区允许编辑时，工具仍可能拒绝读取 Git 内部文件。

## 从源码运行

后端只使用 Python 标准库。macOS 使用 Python 3.9 或更新版本，Windows 使用 Python 3.10 或更新版本。

```sh
git clone https://github.com/YuZhengYYDS/Agent-Loft.git
cd Agent-Loft
python3 -B launch.py
```

Windows 可直接双击仓库中的 `Start.cmd`，或运行 `py -3 -B launch.py`。启动器默认打开 [本机面板](http://127.0.0.1:47831/)。加上 `--no-open` 可仅启动服务。

### 从终端分派任务

请在源码目录或 Windows 便携版目录中运行以下命令。Windows 便携版可将 `python3` 替换为 `.\runtime\python.exe`。Mac 应用包不含 `relay` 脚本，启动应用后可在源码目录中使用该脚本。

```sh
python3 relay list
python3 relay run "对照代码检查文档" --cwd . --plan --review
python3 relay run "列出测试入口" --agents claude --model claude=sonnet --cwd . --plan --wait
python3 relay show TASK_ID
```

`--agents codex,agy,claude` 中第一位负责统筹。加 `--review` 会先等你在面板确认分工。可重复使用 `--model 成员=模型ID`，分别为 `codex`、`agy`、`claude` 指定模型。未指定的成员沿用面板中的选择。

给团队任务加 `--loop` 开启持续分派，选填 `--criteria` 指定验收标准（最多 1000 字）。搭配 `--review` 可逐轮确认分工。`--wait` 会等到任务结束或需要你确认时返回。按 Ctrl+C 只会退出客户端，要停止任务请运行 `python3 relay stop TASK_ID`。

```sh
python3 relay run "检查文档与代码是否一致" --cwd . --plan --loop --criteria "每处差异都附上文件路径和行号" --wait
```

### 本机配置

启动前可设置以下环境变量。修改配置后，请等任务完成，在面板的「连接与设置」中停止本机服务，再次启动。

| 变量 | 作用 |
| --- | --- |
| `RELAY_WORKSPACE` | 指定已有的工作目录 |
| `RELAY_PORT` | 更改本机端口，默认 `47831` |
| `RELAY_DATA` | 指定任务记录和模型偏好的保存目录 |
| `RELAY_CODEX_BIN`、`RELAY_AGY_BIN`、`RELAY_CLAUDE_BIN` | 分别指定可执行文件的绝对路径。Windows 请指向原生 `.exe`，不支持 `.cmd` 或 `.bat` 包装脚本 |

### 数据与权限

服务仅监听 `127.0.0.1`。关闭窗口后，后台任务会继续执行。请在可信的单用户电脑上使用，本机其他进程也能访问面板接口。

任务、工作路径、报告、会话 ID 和模型偏好以明文保存在本机。Mac 默认目录是 `~/Library/Application Support/RelayDesk/`，Windows 为 `%LOCALAPPDATA%\AgentLoft`。频道和分工偏好保存在当前浏览器或窗口。Windows 意外退出时，临时目录可能残留 Antigravity 诊断日志。

模型请求会通过参与的命令行工具发给相应服务商，并使用你的账号额度。请先检查项目中的敏感内容。删除任务不会删除工具自己的历史或撤销项目改动。

## 开发与打包

```sh
python3 -B -m unittest discover -s tests
node --test tests/test_ui.js
python3 tools/render-office.py
python3 tools/render-office.py --lang en
python3 tools/package.py windows
```

测试使用模拟成员，无需模型账号。运行界面测试还需 Node.js。导出办公室图片需要 Chrome 或 Chromium，可用 `CHROME` 指定程序路径。默认导出中文名牌，添加 `--lang en` 可生成英文预览。打包 Windows 时会下载并核对 [CPython 3.14.11 官方嵌入包](https://www.python.org/downloads/release/python-31411/) 的 SHA-256。

Mac 上安装 Xcode 命令行工具后，运行 `bash native/build.sh` 可构建通用应用。运行 `python3 tools/package.py all` 可在 `dist/` 生成三份压缩包和校验文件。

## 许可证

Agent Loft 按 [MIT 许可证](LICENSE) 开源，独立于各 Agent 的提供商。Lucide、Marked 和 DOMPurify 的声明保存在 [licenses](licenses/) 中。Windows 包内的 Python 许可见 `runtime/LICENSE.txt`。
