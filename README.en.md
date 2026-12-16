<div align="center">

<img src="web/img/loft.svg" width="60" alt="">

# Agent Loft

[![MIT License](https://img.shields.io/github/license/YuZhengYYDS/Agent-Loft?style=flat-square&label=License&color=6366f1)](LICENSE)
[![Latest release](https://img.shields.io/github/v/release/YuZhengYYDS/Agent-Loft?style=flat-square&label=Release&color=2563eb)](https://github.com/YuZhengYYDS/Agent-Loft/releases/latest)
[![Build and test status on main](https://img.shields.io/github/actions/workflow/status/YuZhengYYDS/Agent-Loft/verify.yml?branch=main&style=flat-square&label=CI)](https://github.com/YuZhengYYDS/Agent-Loft/actions/workflows/verify.yml)
[![Download for macOS and Windows](https://img.shields.io/badge/Platform-macOS%20%7C%20Windows-64748b?style=flat-square)](#downloads)

[简体中文](README.md)　·　**English (EN)**

**A pixel office for Codex, Antigravity, and Claude Code**

Give your team a goal in chat and watch each agent work at its desk. By default, Codex splits up the work, Antigravity and Claude Code tackle their assignments in parallel, and Codex brings their findings together. Turn on Loop to let the lead assign follow-up work until the team meets the goal or hits a blocker.

[Download v1.5.0](#downloads) · [New in v1.5.0](#loop) · [Progress and cancellation](#task-progress-and-cancellation) · [Choose models](#choose-a-model-for-each-agent) · [Your first task](#your-first-task) · [Run from source](#run-from-source) · [All releases](https://github.com/YuZhengYYDS/Agent-Loft/releases)

</div>

![Three agents at their desks in the pixel office. Antigravity is researching, Codex is planning, and Claude Code is coding.](preview/office-en.png)

## Downloads

[**Release v1.5.0**](https://github.com/YuZhengYYDS/Agent-Loft/releases/tag/v1.5.0) · December 16, 2026 · [SHA-256 checksums](https://github.com/YuZhengYYDS/Agent-Loft/releases/download/v1.5.0/SHA256SUMS.txt)

| System | Processor | Download | Launch |
| --- | --- | --- | --- |
| Windows 10 / 11 | Intel or AMD · x64 | [Windows portable ZIP](https://github.com/YuZhengYYDS/Agent-Loft/releases/download/v1.5.0/Agent-Loft-1.5.0-Windows-x64.zip) | Extract the entire ZIP and double-click `Start.cmd` to open your browser |
| macOS 13+ | Apple silicon · M series | [Mac ZIP · arm64](https://github.com/YuZhengYYDS/Agent-Loft/releases/download/v1.5.0/Agent-Loft-1.5.0-macOS-arm64.zip) | Extract and open `Agent Loft.app` in its own window |
| macOS 13+ | Intel · x86_64 | [Mac ZIP · Intel](https://github.com/YuZhengYYDS/Agent-Loft/releases/download/v1.5.0/Agent-Loft-1.5.0-macOS-x86_64.zip) | Extract and open `Agent Loft.app` in its own window |
| Source | Cross-platform | [v1.5.0 source ZIP](https://github.com/YuZhengYYDS/Agent-Loft/archive/refs/tags/v1.5.0.zip) | [Start the local service with Python](#run-from-source) |

**Windows** includes a portable Python runtime. Keep the extracted files together. For quick access, create a desktop shortcut to `Start.cmd`.

**Mac** users can check the processor under Apple menu → About This Mac. The desktop app needs Python 3.9+ at `/usr/bin/python3`, available with Xcode Command Line Tools. The app is ad hoc signed and has not been notarized by Apple. If macOS blocks it, [run from source](#run-from-source) or [build it locally](#development-and-packaging).

Install and sign in to each agent CLI you want to use. The downloads include Agent Loft only. Each CLI uses your own account and quota.

**Upgrading**　Let current tasks finish. Choose **停止本机服务** (Stop local service) in **连接与设置** (Connection and settings), then quit the old version. Extract the new release into a separate folder, launch it, and check that settings show `Agent Loft v1.5.0 · 构建 9` (build 9). Keep the same data directory to retain task history and model preferences.

## Loop

**New in v1.5.0 and off by default.** With Loop enabled, team tasks have no round limit. Members work in parallel. After each round, the lead checks their reports against the goal and acceptance criteria, then assigns the remaining work, delivers the final result, or explains what’s blocking progress. Direct messages and single-agent `@` mentions still run once.

1. In a team channel, click **Loop** at the upper right of the message box and turn on **启用 Loop** (Enable Loop). You can also enable it in **分工设置** (Team settings).
2. Optionally enter **本次验收标准** (Acceptance criteria), such as “All tests pass and the report includes the test command and its output.” Leave it blank to use the task goal. Agent Loft remembers the switch. The criteria apply only to the next team task in the current channel and project.
3. To let the lead proceed automatically, **leave 每轮分派前由我确认和修改分工 unchecked**. Check it to review and edit assignments before each round. Save your settings and send the task.

Both team chat and the pixel office show the current round. In chat, expand an earlier round to see its assignments and reports, or export reports from all rounds as a single Markdown file. If the lead fails or returns an unclear decision, Agent Loft stops dispatching and keeps the reports already delivered.

> [!NOTE]
> Each round uses model quota. Tasks keep running after you close the window. To end an active loop, click **停止任务** (Stop task) in chat or **停止循环** (Stop loop) in the activity panel. Turning off the Loop switch affects future tasks only.

## Task progress and cancellation

- **Follow progress.** The dashboard groups updates that arrive within about 120 milliseconds. While you read earlier reports, new activity appears under the relevant step without scrolling you back to the bottom. The dashboard catches up when you return to the window.
- **See how long you’ve been waiting.** After 20 seconds without an update, chat shows **距上次进展** (Time since last update) for that step. The task is still running.
- **Stop a task.** Queued tasks cancel immediately. Running tasks show **正在停止** (Stopping) while they shut down. Agent Loft ignores late replies and prevents further automatic retries and summaries. Completed reports stay available. Stopping a task does not undo file edits.
- **Save progress.** The service batches routine progress updates about every half second to reduce disk writes. It saves status changes, alerts, session IDs, and results immediately. An unexpected exit may lose the latest batch of progress updates.

## Choose a model for each agent

Choose separate models for Codex, Antigravity, and Claude Code. You can also change just one agent and leave the others on their CLI defaults.

1. Click **模型** (Models) next to the message box in either view, or click a desk and select **选择模型** (Choose models).
2. Pick a model from each agent’s menu. **刷新列表** (Refresh) queries the signed-in CLIs again. If a model is missing, choose **手动输入模型 ID** (Enter a model ID). Access depends on your account and CLI version.
3. Click **保存选择** (Save). The desktop app and browsers connected to the same local service share your choices for new tasks. To reset one agent, select **跟随工具默认** (Use CLI default) and save.

The lead uses the same selection for assignment and summary. Chat, task activity, and Markdown exports show the models you specified. You can switch models for a **追问** (Follow-up) or **重试** (Retry) without changing your saved preferences. Switching models on a follow-up starts a new session with the previous reply as context.

You can also [assign tasks from a terminal](#assign-tasks-from-a-terminal) and use `--model` to override a choice for one task. Agent Loft leaves your editor and CLI settings unchanged.

## Your first task

The v1.5.0 interface is in Simplified Chinese. The English preview above uses translated labels. The steps below include the exact text to look for in the app.

1. **Connect your agents.** Check that each CLI responds in a terminal. Open **我** (Me) in the lower left and select **重新检测** (Check again). If you have one agent installed, start with **私聊** (Direct messages).
2. **Choose a project.** Click the folder in the upper right and select a working directory. On first launch, Agent Loft creates an empty `AgentLoft-Workspace` folder in your home directory.
3. **Review the plan.** Open **分工设置** (Team settings), choose the lead and team members, and check **每轮分派前由我确认和修改分工** (Review assignments before each round). For your first task, select **仅分析** (Analysis only) in the message composer.
4. **Send a goal.** Paste the example below into **团队协作** (Team) and press ⌘ Enter on Mac or Ctrl Enter on Windows. When the plan appears, select **检查并分派** (Review assignments), edit it if needed, then click **确认分派** (Confirm).

> Review this project from a new contributor’s perspective. Antigravity, compare the README with the project files and flag missing setup steps. Claude Code, check the startup scripts and tests. Codex, rank the three most important issues and include file paths and steps to verify each one. Write the final report in English.

| Agent | Local command | Default role |
| --- | --- | --- |
| [Codex CLI](https://developers.openai.com/codex/cli/) | `codex` | Assigns work, checks the reports, and writes the summary |
| [Antigravity CLI](https://antigravity.google/docs/cli/headless/) | `agy` | Works on its assignment and reports progress and results |
| [Claude Code](https://code.claude.com/docs/en/cli-reference) | `claude` | Works alongside Antigravity and submits its own report |

### Two views of the same task

- **Team chat (团队聊天)** supports channels, direct messages, and `@` mentions for individual assignments. Ask a follow-up on a reply, search with ⌘ K or Ctrl K, or export a conversation as Markdown.
- **Pixel office (像素办公室)** updates as work progresses. Click a desk to see the assignment or message the agent. Click an activity entry to return to the conversation.
- **Editor integration** sends drafts to the Claude Code extension in VS Code or to Antigravity. Review and send the draft there. The office tracks tasks started in Agent Loft. Existing editor conversations stay separate.

> [!IMPORTANT]
> **All participating agents can edit the selected project by default.** Save your work before dispatching a task. Give agents separate files to edit. Stopping a task does not undo changes. Choose **仅分析** before sending for an analysis-only task. The operating system and each CLI can still deny individual operations.

### When an agent stops

With Loop off, the default team typically produces three reports. If Antigravity stops but Claude Code and the lead both deliver, the dashboard shows **部分完成 2/3** (2 of 3 reports delivered). Assigning the work does not count as a report. With Loop on, the lead can take over unfinished work and check the results before deciding whether to continue.

1. Choose **单独重试 Antigravity** (Retry Antigravity only) under its message. Keep the original model or choose a different one, then click **确认重试** (Confirm retry). Agent Loft keeps Claude Code’s report and asks the lead for a fresh summary. Use **重试未完成部分** to retry all unfinished steps.
2. Choose **导出已有报告** (Export available reports) while a retry is running. When the new summary arrives, you can inspect earlier versions and export them together as Markdown. Report history cannot undo file changes.
3. After a recognized tool permission denial, only assignment planning and analysis-only steps get one automatic text-only retry. Blocked edits stay marked as failed. Typing “我批准了” in chat can open a review or retry dialog. It cannot authorize terminal commands.

**Working with Antigravity**　Select the project folder and name the relevant files in the assignment. For example, “Compare the version numbers in README.md and native/Info.plist. List anything you can’t verify.” The dashboard distinguishes file access errors from command permission errors. Even in edit mode, the CLI may restrict access to Git metadata.

## Run from source

The backend uses only the Python standard library. Use Python 3.9+ on macOS or Python 3.10+ on Windows.

```sh
git clone https://github.com/YuZhengYYDS/Agent-Loft.git
cd Agent-Loft
python3 -B launch.py
```

On Windows, double-click `Start.cmd` in the repository or run `py -3 -B launch.py`. The launcher opens the [local dashboard](http://127.0.0.1:47831/) by default. Add `--no-open` to start the service without opening a browser.

### Assign tasks from a terminal

Run these commands from the source tree or the Windows portable folder. On Windows, you can use the bundled `.\runtime\python.exe` in place of `python3`. The Mac app omits the `relay` script. Start the app, then run the script from the source tree.

```sh
python3 relay list
python3 relay run "Check the documentation against the code" --cwd . --plan --review
python3 relay run "List the test entry points" --agents claude --model claude=sonnet --cwd . --plan --wait
python3 relay show TASK_ID
```

The first agent in `--agents codex,agy,claude` leads the team. With `--review`, the team waits for you to approve assignments in the dashboard. Repeat `--model AGENT=MODEL_ID` to specify models for `codex`, `agy`, or `claude` independently. Other agents keep the choices saved in the dashboard.

Use `--loop` for a team task. Optionally supply `--criteria` (up to 1,000 characters) and add `--review` to approve each round. The `--wait` option returns when the task ends or needs your approval. Ctrl+C only exits the client. To stop the task, run `python3 relay stop TASK_ID`.

```sh
python3 relay run "Check the docs against the code" --cwd . --plan --loop --criteria "Include a file path and line number for every discrepancy" --wait
```

### Local settings

Set these environment variables before launch. To apply changes, wait for tasks to finish, select **停止本机服务** (Stop local service) under **连接与设置** (Connection and settings), and restart Agent Loft.

| Variable | Purpose |
| --- | --- |
| `RELAY_WORKSPACE` | Use an existing folder as the default working directory |
| `RELAY_PORT` | Change the local port from `47831` |
| `RELAY_DATA` | Choose where to store task records and model preferences |
| `RELAY_CODEX_BIN`, `RELAY_AGY_BIN`, `RELAY_CLAUDE_BIN` | Set absolute paths to the CLI executables. Windows requires native `.exe` files and cannot use `.cmd` or `.bat` wrappers |

### Data and permissions

The service listens only on `127.0.0.1`. Tasks keep running when you close the window. Other processes on the same computer can access the local API, so use Agent Loft on a trusted, single-user machine.

Agent Loft stores tasks, project paths, reports, session IDs, and model preferences in plain text. The default folder is `~/Library/Application Support/RelayDesk/` on Mac and `%LOCALAPPDATA%\AgentLoft` on Windows. The current browser or app window stores channel and team preferences. On Windows, an unexpected exit can leave Antigravity diagnostic logs in the temporary directory.

Participating CLIs can send prompts and relevant project content to their model providers. Check for sensitive data before sharing a project. Deleting a task leaves CLI histories and project changes intact.

## Development and packaging

```sh
python3 -B -m unittest discover -s tests
node --test tests/test_ui.js
python3 tools/render-office.py
python3 tools/render-office.py --lang en
python3 tools/package.py windows
```

Tests use simulated agents and require no model accounts. The UI tests run on Node.js. The office preview renderer needs Chrome or Chromium. Set `CHROME` to the browser executable if needed. The default preview uses Chinese labels. Pass `--lang en` for English. The Windows build downloads the [official CPython 3.14.11 embedded runtime](https://www.python.org/downloads/release/python-31411/) and verifies its SHA-256 checksum.

On a Mac with Xcode Command Line Tools, run `bash native/build.sh` to build a universal app. Run `python3 tools/package.py all` to create all three ZIPs and the checksum file in `dist/`.

## License

Agent Loft is an independent project released under the [MIT License](LICENSE). See [licenses](licenses/) for Lucide, Marked, and DOMPurify notices. The Windows package includes the Python license in `runtime/LICENSE.txt`.
