<div align="center">

# <img src="web/img/loft.svg" width="40" height="40" align="absmiddle" alt=""> Agent Loft

[![MIT License](https://img.shields.io/github/license/YuZhengYYDS/Agent-Loft?style=flat-square&label=License&color=6366f1)](LICENSE) [![Latest release](https://img.shields.io/github/v/release/YuZhengYYDS/Agent-Loft?style=flat-square&label=Release&color=2563eb)](https://github.com/YuZhengYYDS/Agent-Loft/releases/latest) [![Build and test status on main](https://img.shields.io/github/actions/workflow/status/YuZhengYYDS/Agent-Loft/verify.yml?branch=main&style=flat-square&label=CI)](https://github.com/YuZhengYYDS/Agent-Loft/actions/workflows/verify.yml) [![Download for macOS and Windows](https://img.shields.io/badge/Platform-macOS%20%7C%20Windows-64748b?style=flat-square)](#downloads)

[简体中文](README.md)　·　**English (EN)**

**One developer workbench, three pixel desks**

Open a project, start an agent chat or terminal, and review Git changes in the same window. Click a pixel desk to resume a session or create a bot group so members can ask one another for feedback.

[🛠️ Workbench · macOS source preview](studio/README.md#english)　 [📦 Legacy v1.5.0 downloads](#downloads)

</div>

![The pixel office inside the Agent Loft workbench](studio/preview/workbench.png)

> The downloads and instructions below apply to v1.5.0. The new preview opens directly in the workbench. See the [Mac build guide](studio/README.md#english) to run it locally.

## Downloads

[**Release v1.5.0**](https://github.com/YuZhengYYDS/Agent-Loft/releases/tag/v1.5.0) · December 16, 2026 · [SHA-256 checksums](https://github.com/YuZhengYYDS/Agent-Loft/releases/download/v1.5.0/SHA256SUMS.txt) · [All releases](https://github.com/YuZhengYYDS/Agent-Loft/releases)

| System | Processor | Download |
| --- | --- | --- |
| 🪟 Windows 10 / 11 | Intel or AMD | [Windows x64 ZIP](https://github.com/YuZhengYYDS/Agent-Loft/releases/download/v1.5.0/Agent-Loft-1.5.0-Windows-x64.zip) |
| 🍎 macOS 13+ | Apple silicon | [macOS ARM64 ZIP](https://github.com/YuZhengYYDS/Agent-Loft/releases/download/v1.5.0/Agent-Loft-1.5.0-macOS-arm64.zip) |
| 🍎 macOS 13+ | Intel | [macOS x86_64 ZIP](https://github.com/YuZhengYYDS/Agent-Loft/releases/download/v1.5.0/Agent-Loft-1.5.0-macOS-x86_64.zip) |
| 🧩 Source | Any | [Source ZIP](https://github.com/YuZhengYYDS/Agent-Loft/archive/refs/tags/v1.5.0.zip) |

🪟 **Windows**　Extract all files and double-click `Start.cmd` to open the dashboard in your browser. Keep the bundled Python runtime in place. For quick access, create a desktop shortcut to `Start.cmd`.

🍎 **macOS**　Check Apple menu → About This Mac. Choose ARM64 for Apple silicon (M series) or x86_64 for Intel. Unzip and open `Agent Loft.app`.

<details>
<summary>🐍 Mac requires Python 3.9+ · Setup and app signing</summary>

The desktop app uses `/usr/bin/python3`, available with Xcode Command Line Tools. The app has an ad hoc signature and has not been notarized by Apple. If macOS blocks it, [run from source](#run-from-source) or [build it locally](#development-and-packaging).

</details>

<details>
<summary>📂 Upgrade and keep your history</summary>

Let your tasks finish. Choose **连接与设置** (Connection and settings) → **停止本机服务** (Stop local service), then quit the old version. Extract the new release into a separate folder. Keep the same data directory to retain task history and model preferences. Open settings and check for `Agent Loft v1.5.0 · 构建 9` (build 9).

</details>

## Your first task

Install and sign in to the command-line tools (CLIs) you want to use. Click an agent’s name for its CLI documentation. By default, Codex leads while Antigravity and Claude Code work in parallel. Here’s how they check a README.

<div align="center">
<table>
<tr>
  <td align="center" width="240">
    <a href="https://developers.openai.com/codex/cli/"><img src="web/img/codex.svg" width="48" height="48" alt=""><br><strong>Codex</strong></a><br>
    <code>codex</code><br>Assign and review
  </td>
  <td align="center" width="240">
    <a href="https://antigravity.google/docs/cli/headless/"><img src="web/img/agy.svg" width="48" height="48" alt=""><br><strong>Antigravity</strong></a><br>
    <code>agy</code><br>Check dependencies
  </td>
  <td align="center" width="240">
    <a href="https://code.claude.com/docs/en/cli-reference"><img src="web/img/claude.svg" width="48" height="48" alt=""><br><strong>Claude Code</strong></a><br>
    <code>claude</code><br>Check startup commands
  </td>
</tr>
</table>
</div>

1. **Connect the team.** Check that each CLI responds in a terminal. Click **我** (Me) in the lower left, then **重新检测** (Check again). In **分工设置** (Team settings), choose one lead and one or two teammates. Click **保存分工** (Save team). With one CLI, use **私聊** (Direct messages) or start a message with an `@` mention.
2. **Choose a project.** Click the folder in the upper right and select a project with a README. Click **使用此目录** (Use this folder). The default workspace, `~/AgentLoft-Workspace`, starts empty.
3. **Send the task.** In **团队协作** (Team), switch **允许编辑** (Allow edits) to **仅分析** (Analysis only). For multiple rounds, [set up Loop](#loop) first. Enter the goal below and press `⌘ Enter` on Mac or `Ctrl Enter` on Windows.

> Check the install and startup steps in the README. List any commands that need fixing.

### Two views of the same task

![Codex assigns dependency checks to Antigravity and startup checks to Claude Code in team chat.](preview/chat-en.png)

- **💬 Team chat (团队聊天)** lets you read the reports and summary, ask follow-up questions, search with `⌘ K` or `Ctrl K`, and export the conversation as Markdown.
- **🏢 Pixel office (像素办公室)** shows each agent at work. Click a desk to see the assignment or message the agent. Click a step under **任务动态** (Activity) to return to the conversation.

> [!IMPORTANT]
> **Analysis only** applies to every round of this task. The message box resets to **Allow edits** after you send. By default, all participating agents can edit the selected project within the permissions of their CLI and operating system. Save your work first and give agents separate files to edit.

## Loop

Team tasks run once by default. Turn on **Loop** to let the lead decide after each round whether to assign more work, deliver the result, or explain what’s blocking progress. **There’s no round limit.** Direct messages and single-agent `@` mentions always run once.

Before sending a team task, click **Loop** at the upper right of the message box. Turn on **启用 Loop** (Enable Loop), optionally fill in **本次验收标准** (Acceptance criteria), and click **保存设置** (Save settings). Leave the criteria blank to use the task goal. If you already sent the example, select **仅分析** again and resend it.

> Check the macOS and Windows startup commands. Cite each file and line number.

In the sample project `garden-demo`, the first round covers only macOS. Codex requests a Windows check in round two. The combined report recommends replacing `start.bat` with `Start.cmd` on line 24 of the sample README.

| Set the criteria | Review round 2 |
| :---: | :---: |
| ![Loop settings with automatic dispatch and acceptance criteria for macOS and Windows](preview/loop-en.png) | ![Codex reviews the Windows entry point and delivers the combined report in round two](preview/report-en.png) |

- **Review assignments.** The lead assigns work automatically by default. To review each round first, check **每轮分派前由我确认和修改分工** and use **检查并分派** (Review and assign) → **确认分派** (Confirm).
- **Read the results.** Both views show the current round. Expand any round in chat to see its assignments and reports, or export all rounds together.
- **Reuse settings.** The window remembers the Loop and review switches. Criteria apply to the next team task in the current channel and project. Refreshing clears unsent criteria.

## Task progress and cancellation

**Each round uses model quota. Tasks keep running when you close the window.** Click **停止任务** (Stop task) in chat or **停止循环** (Stop loop) in Activity to end the current task. Turning off Loop affects future tasks only. Completed reports and file edits stay in place.

| Status | What it means |
| --- | --- |
| 距上次进展 · Last update | The step has gone 20 seconds without an update. It’s still running. You can wait or stop the task. |
| 部分完成 2/3 · Partial result | Two of the default team’s three reports arrived. Assigning work doesn’t count as a report. Expand the failed step for details. |
| 任务受阻 · Blocked | The lead ended the loop. Send the missing information in the same channel and project to include the previous context by default. |
| 正在停止 · Stopping | Agent Loft waits for the process to exit, ignores late replies, and cancels further retries and summaries. Queued tasks cancel immediately. |

### When an agent stops

The lead tries to cover unfinished work and check the result. If Antigravity fails, click **单独重试 Antigravity** (Retry Antigravity only) under its message, choose a model, then click **确认重试** (Confirm retry). Agent Loft keeps the other reports and asks the lead for a new summary. Use **重试未完成部分** to retry all unfinished steps. Loop resumes from the current round.

Choose **导出已有报告** (Export available reports) during a retry. Afterward you can compare summaries and export them together. If the lead fails or gives no clear decision, Agent Loft stops assigning work and keeps the reports.

<details>
<summary>🔐 A CLI denied file access or a terminal command</summary>

When Agent Loft recognizes a permission denial during planning or an analysis-only step, it retries once using text alone. Denied edits count as failures. Typing “我批准了” in chat can open a review or retry dialog. Terminal approval still belongs to the CLI.

For Antigravity, select the project folder and name specific files in the task, such as “Compare the version numbers in `README.md` and `native/Info.plist`.” The dashboard distinguishes file access from command permissions. The CLI may restrict access to Git metadata even with edits enabled.

</details>

## Choose a model for each agent

Click **模型** (Models) by the message box, or select a desk → **选择模型** (Choose models). Change any agent’s model and click **保存选择** (Save). The lead uses the same model for assignments and summaries. Other agents keep their settings. Select **跟随工具默认** to restore an agent’s CLI default.

- **Missing a model?** Click **刷新列表** (Refresh) or **手动输入模型 ID** (Enter a model ID). Availability depends on the account and CLI version.
- **Try a model once.** Pick a model for a follow-up or retry, or use `--model` when you [assign tasks from a terminal](#assign-tasks-from-a-terminal). Switching models on a follow-up starts a new session with the previous reply as context.
- **Check your choices.** Chat, Activity, and exported reports show the models you picked. The desktop app and browsers connected to the same service share these preferences for new tasks.

## Run from source

The backend uses only the Python standard library. Use Python 3.9+ on macOS or Python 3.10+ on Windows. If you downloaded the source ZIP, run the launch command inside the extracted folder.

```sh
git clone https://github.com/YuZhengYYDS/Agent-Loft.git
cd Agent-Loft
python3 -B launch.py
```

On Windows, double-click `Start.cmd` or run `py -3 -B launch.py`. The launcher opens the [local dashboard](http://127.0.0.1:47831/) by default. Add `--no-open` to start the service without opening a browser.

### Assign tasks from a terminal

Start Agent Loft, then run `relay` from the source tree or the Windows portable folder. Mac app users can run the script from the source tree. On Windows, you can replace `python3` with `.\runtime\python.exe`. The example checks the current folder. Replace the dot in `--cwd .` with another project’s path to check it instead.

```sh
python3 relay run "Check README startup commands" --cwd . --plan --loop --criteria "Cite each file and line number" --wait
```

| Option | Effect |
| --- | --- |
| `--agents codex,agy,claude` | The first agent leads. For a solo task, specify one name and omit `--loop`. |
| `--model claude=sonnet` | Override one agent’s model for this task. Use once per agent. Unspecified agents keep their saved preferences. |
| `--plan` | Analyze only. Edits are allowed by default. |
| `--loop`, `--criteria` | Enable Loop with optional acceptance criteria of up to 1,000 characters. |
| `--review` | Wait for you to approve assignments in the dashboard before each round. |
| `--wait` | Return when the task ends, hits a blocker, or needs approval. |

Find the task ID with `python3 relay list` and read the report with `python3 relay show TASK_ID`. `Ctrl+C` exits only the client. To stop the task, run `python3 relay stop TASK_ID`.

## Data and permissions

The service listens only on `127.0.0.1`. Other processes on the same computer can access its API. Use a trusted, single-user machine. Each CLI uses your account and quota and can send prompts and relevant project content to its model provider. Check for sensitive data before assigning work.

- **Local records.** Agent Loft stores tasks, project paths, reports, session IDs, and model preferences in plain text in `~/Library/Application Support/RelayDesk/` on Mac or `%LOCALAPPDATA%\AgentLoft` on Windows. Deleting a task leaves CLI history and project edits intact. An unexpected exit on Windows may leave Antigravity diagnostic logs in the temporary folder.
- **Window preferences.** The current browser or app window stores channel and team settings.
- **Editor sessions.** Send a draft to the Claude Code extension in VS Code or to Antigravity. Review and send it there. The conversation stays in your editor. The office tracks tasks started in Agent Loft.

<details>
<summary>⏱️ How Agent Loft displays and saves progress</summary>

Chat groups updates within about 120 milliseconds under the relevant step and keeps your place as you read earlier reports. The dashboard catches up when you return to the window. The service saves routine progress about every half second and saves status changes, alerts, session IDs, and reports immediately. An unexpected exit may lose the latest batch of routine updates.

</details>

### Local settings

Set environment variables before launch. To apply new settings, let tasks finish, choose **连接与设置** (Connection and settings) → **停止本机服务** (Stop local service), and restart Agent Loft.

| Variable | Purpose |
| --- | --- |
| `RELAY_WORKSPACE` | Use an existing folder as the default workspace |
| `RELAY_PORT` | Change the local port from `47831` |
| `RELAY_DATA` | Choose where to store task records and model preferences |
| `RELAY_CODEX_BIN`, `RELAY_AGY_BIN`, `RELAY_CLAUDE_BIN` | Set absolute paths to CLI executables. Windows requires native `.exe` files and cannot use `.cmd` or `.bat` wrappers |

## Development and packaging

| Task | Command |
| --- | --- |
| Backend tests | `python3 -B -m unittest discover -s tests` |
| UI tests | `node --test tests/test_ui.js` |
| Render the office preview | `python3 tools/render-office.py` with optional `--lang en` for English labels |
| Build the Windows portable ZIP | `python3 tools/package.py windows` |
| Build the universal Mac app | `bash native/build.sh` |
| Create all three ZIPs and checksums | `python3 tools/package.py all` writes to `dist/` |

Tests use simulated agents. UI tests require Node.js. The preview renderer needs Chrome or Chromium. Set `CHROME` to the browser executable if needed. Windows packaging downloads the [CPython 3.14.11 embedded runtime](https://www.python.org/downloads/release/python-31411/) and verifies its SHA-256 checksum. Building the Mac app or the full release requires a Mac with Xcode Command Line Tools.

## License

Agent Loft is an independent project released under the [MIT License](LICENSE). The desktop workbench is built on Orca (MIT, © Lovecast Inc.; 基于 Orca（MIT，© Lovecast Inc.）); see [studio/ORCA-LICENSE](studio/ORCA-LICENSE). See [licenses](licenses/) for Lucide, Marked, and DOMPurify notices. The Windows package includes the Python license in `runtime/LICENSE.txt`.
