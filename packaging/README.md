# Agent Loft desktop · packaging

## 中文

本仓库是 Agent Loft 桌面版源码：Orca v1.4.312 源码（MIT，© Lovecast Inc.），之后每个原补丁、`brand.py` 品牌化结果和像素办公室各为一次提交。`packaging/` 存放构建工具。构建时 `packaging/build.py` 把已跟踪文件（工作区内容，不含 `packaging/`）导出到仓库外的全新目录（`--stage`，默认为仓库旁的 `<仓库名>-stage`），并链接为 `.loft-core`，生成 `src/shared/loft-build.ts`（正式版与试用版只在这个文件上不同，Bundle ID 由 `electron.vite.config.ts` 的 `LOFT_BUNDLE_ID` 注入主进程，见 `loft_build.py`），离线编译后用锁定的 Orca 1.4.312 运行时 ZIP 组装应用（`bundle.py`，行为与旧管线相同）。源码改动后再次构建前，请移走 `.loft-core` 链接及其目录。

macOS 正式版（离线依赖、固定 1.6.1 助手，建议用独立的 HOME/TMPDIR）：

```sh
python3 -B packaging/build.py --runtime "$CACHE/Orca-1.4.312-arm64-mac.zip" \
  --offline-deps "$DEPS" --helper-source "$HELPERS" --output "$work/Agent Loft.app"
codesign --verify --strict --deep "$work/Agent Loft.app"
python3 -B packaging/tools/check_orca_residue.py "$work/Agent Loft.app" --expect-version 1.8.2
```

试用版：`python3 -B packaging/build.py --trial --output "$work/Agent Loft Trial.app"`（不加 `--offline-deps` 时走 pnpm 安装依赖；加 `--offline-deps "$DEPS" --runtime …` 则离线编译，助手从源码构建，不需要 `--helper-source`）。Windows：见 [WINDOWS.md](WINDOWS.md)，`windows/*.patch` 只在 Windows 上叠加。

安装或更新（检查签名、正常退出旧版、旧版移入废纸篓；`--rollback` 回滚，`--dry-run` 预演）：`packaging/tools/install_app.py "$work/Agent Loft.app"`（也接受发布 ZIP，默认目标 `~/Applications/Agent Loft Preview/Agent Loft.app`）。

测试：`python3 -B -m unittest discover -s packaging/tools -p 'test_*.py'`、`python3 -B -m unittest discover -s packaging/tests -p 'test_*.py'`、`node packaging/tools/test_package.cjs`（后两项需已准备的 `.loft-core`）。

### 升级到 1.7.0（移除 orca 兼容层）

- 命令只剩 `agent-loft`，`orca` 已删除；脚本、别名里的 `orca …` 改成 `agent-loft …`，并删掉自建的指向旧 `bin/orca` 的链接（如 `/usr/local/bin/orca`）。
- 环境变量请用 `AGENT_LOFT_*`；`ORCA_*` 不再是公开接口，`agent-loft` 启动器不再把它复制成 `AGENT_LOFT_*`，以后的版本可能停止读取。
- 技能 `orca-cli`、`orca-jira` 等 8 个旧名和 `orca-chat-visuals` 已删除；`agent-loft skills get orca-…` 会提示改用对应的 `agent-loft-…`。
- 插件编写与安装只认 `agent-loft-plugin.json`；只有 `orca-plugin.json` 的目录会报错，按提示改名即可（`mv orca-plugin.json agent-loft-plugin.json`）。已安装的插件不受影响。
- 仓库里的 `orca.yaml` 仍会读取（仅当没有 `agent-loft.yaml` 时），环境诊断和仓库设置会提示改名：`git mv orca.yaml agent-loft.yaml`。
- 旧版本写下的对话、设置、邮件和机器人记录照常可读，无需迁移。

### 升级到 1.7.1（去掉可见的 orca 名称）

- 进程、助手和资料目录里的数据文件改用 `agent-loft-*` 名称（如 `agent-loft-terminal-host`、`agent-loft-runtime.json`）。首次启动时把旧文件复制成新名称，旧文件原样保留，回滚到 1.7.0 仍能读到。复制只做一次：回滚后在 1.7.0 里做的改动，再次升级时不会带过来。
- 环境变量只用 `AGENT_LOFT_*`：终端、代理、Bot 和脚本不再收到 `ORCA_*`（`ORCA_ROOT_PATH`、`ORCA_WORKTREE_PATH`、`ORCA_WORKSPACE_NAME` 暂时两种写法都有）。
- 仓库里的 `orca.yaml` 不再读取：只有 `orca.yaml`、没有 `agent-loft.yaml` 的仓库，新建工作区时不会运行其中的 setup 脚本和钩子。请运行 `git mv orca.yaml agent-loft.yaml`。环境诊断和仓库设置会在发现这种仓库时提示（只检查文件是否存在，不读内容；1.8.0 删除这条提示）。
- 升级前已打开的终端仍由旧的 `orca-terminal-host` 托管，可照常使用，关掉这些终端后它就退出。
- 回滚到 1.7.0 后，代理的托管状态钩子会出现两份（状态照常，每个事件报两次）；再次升级到 1.7.1 会自动去重。

### 升级到 1.8.0（插件 SDK 只用 Agent Loft 名称）

- 插件 SDK 的旧名称已删除，不再兼容：`engines.orca` → `engines["agent-loft"]`，`window.orca` → `window.loft`，模块 `orca`、`orca/host`、`orca/testing`、`orca/worker` → `agent-loft`、`agent-loft/host`、`agent-loft/testing`、`agent-loft/worker`，`activate(orca)` → `activate(loft)`，清单文件 `orca-plugin.json` → `agent-loft-plugin.json`。
- 只用旧名称的插件在插件列表里显示为无效，提示“This plugin uses the old plugin API (…); update it to …”；`plugin check` 和 `plugin test` 给出同样的提示。按提示改名后重新加载即可。
- 插件目录里生成的 `.orca/types`、`.orca/shots` 改为 `.agent-loft/types`、`.agent-loft/shots`。旧目录不再使用，也不迁移，可以直接删除。
- 内置主题和 Multipass 配方升级为 1.0.2 版并原地替换，主题设置保持不变；改动过的本地副本照旧保留。
- 插件 catalog 仓库必须发布 `agent-loft-catalog.json`；`orca-catalog.json` 和 `orca-marketplace.json` 不再读取。
- 环境变量不再有 `ORCA_*` 写法：setup 脚本（`agent-loft.yaml` 和任务文件夹的配套仓库）只收到 `AGENT_LOFT_ROOT_PATH`、`AGENT_LOFT_WORKTREE_PATH`、`AGENT_LOFT_WORKSPACE_NAME`；临时 VM 配方只收到 `AGENT_LOFT_VM_MODE`、`AGENT_LOFT_REPO_URL` 等 `AGENT_LOFT_*` 名称，不再有 `ORCA_VM_MODE`、`ORCA_REPO_URL`、`ORCA_VERSION` 等；手动设置的覆盖和调试开关（如 `ORCA_SYSTEM_SSH_PATH`、`ORCA_UNZIP_BIN`、`ORCA_USE_RUST_PTY_HOST`、`ORCA_DAEMON_MAX_HOST_TERMINALS`、`ORCA_DISABLE_GPU`）只认 `AGENT_LOFT_*` 写法。把脚本和环境里的 `ORCA_` 改成 `AGENT_LOFT_` 即可。
- Windows：便携包不再带上游的 `resources\bin\orca.cmd`，请用 `agent-loft.exe`；1.8.0 起 `orca.exe` 也已删除。`%LOCALAPPDATA%\Orca` 和 `Orca.*` 文件关联属于同机安装的上游 Orca，Agent Loft 不读也不删。

### 升级到 1.8.1

- 新增多层像素办公楼（Living Pixel Tower）与侧边栏 Office 工作区（群聊与花名册自动同步），并修复随包内置插件升级与无效插件提示（兼容 1.8.0 数据目录，无需额外迁移）。

### 升级到 1.8.2

- 修复像素办公楼（Living Pixel Tower）动画同步：准确关联 Office 群聊轮次、多跳子 worker 链与无标签页后台实时活动卡片，隔离配对 HUB 宿主归属，优先识别显式失败/取消轮次并按 `needs-input > waiting > running` 排序活跃任务状态，同步更新指挥板活动记录（兼容 1.8.1 数据目录，无需额外迁移）。

## English

This repository holds the Agent Loft desktop source: the Orca v1.4.312 source (MIT, © Lovecast Inc.) followed by one commit per former patch, the `brand.py` output and the pixel office. `packaging/build.py` exports the tracked files (working-tree content, without `packaging/`) to a fresh stage outside the repository (`--stage`, default `<repository>-stage` beside it) linked as `.loft-core`, writes `src/shared/loft-build.ts` (the only file that differs between production and trial; `electron.vite.config.ts` passes its bundle ID to the main process as `LOFT_BUNDLE_ID`, see `loft_build.py`), compiles offline and assembles the app from the locked Orca 1.4.312 runtime ZIP with `bundle.py`, unchanged from the old pipeline. After changing the source, move the `.loft-core` link and its stage aside before the next build.

Production macOS build: the command above (`--runtime`, `--offline-deps`, `--helper-source`, `--output`), preferably with an isolated HOME/TMPDIR. Trial: add `--trial`; without `--offline-deps` it installs dependencies with pnpm, with `--offline-deps` and `--runtime` it compiles offline and builds the helpers from source (no `--helper-source`). Windows: see [WINDOWS.md](WINDOWS.md); `windows/*.patch` are applied on Windows only. Install or update (signature checks, graceful quit, old version moved to the Trash; `--rollback`, `--dry-run`): `packaging/tools/install_app.py "$work/Agent Loft.app"` (also accepts a release ZIP). Tests: the three commands listed above; the installer has its own `python3 packaging/tools/test_install_app.py`.

Upgrading to 1.7.0 (orca compatibility layer removed): the `orca` command is gone, so use `agent-loft` in scripts and aliases and delete any link you made to the old `bin/orca` (such as `/usr/local/bin/orca`). Set `AGENT_LOFT_*` environment variables; `ORCA_*` is no longer a public interface: the `agent-loft` launcher no longer copies it to `AGENT_LOFT_*`, and later versions may stop reading it. The eight `orca-*` skill names and `orca-chat-visuals` are removed; `agent-loft skills get orca-…` names the `agent-loft-…` replacement. Plugin authoring and installation read only `agent-loft-plugin.json`; a folder with only `orca-plugin.json` is refused with a rename hint (`mv orca-plugin.json agent-loft-plugin.json`); installed plugins keep working. A repository `orca.yaml` is still read when `agent-loft.yaml` is missing, and the environment doctor and repository settings suggest `git mv orca.yaml agent-loft.yaml`. Chats, settings, mail and bot records written by earlier versions are still read; nothing needs migrating.

Upgrading to 1.7.1 (visible orca names removed): processes, helpers and the data files in the profile use `agent-loft-*` names (such as `agent-loft-terminal-host` and `agent-loft-runtime.json`). On first start the old files are copied to the new names and left in place, so a rollback to 1.7.0 still finds them; the copy runs once, so changes made in 1.7.0 after a rollback are not carried over when you upgrade again. Environment variables are `AGENT_LOFT_*` only: terminals, agents, Bots and scripts no longer receive `ORCA_*` (`ORCA_ROOT_PATH`, `ORCA_WORKTREE_PATH` and `ORCA_WORKSPACE_NAME` keep both spellings for now). A repository `orca.yaml` is no longer read, so a repository with only `orca.yaml` and no `agent-loft.yaml` runs none of its setup script or hooks. Run `git mv orca.yaml agent-loft.yaml`. The environment doctor and repository settings point out such repositories (they only check that the file exists and never read it; the hint is removed in 1.8.0). Terminals opened before the upgrade stay on the old `orca-terminal-host`, which exits once they are closed. After a rollback to 1.7.0 the managed status hooks appear twice (status still works, each event is reported twice); upgrading to 1.7.1 again removes the duplicates.

Upgrading to 1.8.0 (the plugin SDK uses only Agent Loft names): the old plugin SDK names are removed, not aliased. Use `engines["agent-loft"]` instead of `engines.orca`, `window.loft` instead of `window.orca`, the modules `agent-loft`, `agent-loft/host`, `agent-loft/testing` and `agent-loft/worker` instead of `orca` and `orca/*`, `activate(loft)` instead of `activate(orca)`, and `agent-loft-plugin.json` instead of `orca-plugin.json`. A plugin that uses only old names is listed as invalid with "This plugin uses the old plugin API (…); update it to …", and `plugin check` and `plugin test` say the same. Generated plugin folders move from `.orca/{types,shots}` to `.agent-loft/{types,shots}`; the old folders are no longer used or migrated, so delete them. The bundled themes and Multipass recipes upgrade in place to 1.0.2 and keep their settings; a modified local copy is kept as before. Catalogs must publish `agent-loft-catalog.json`; `orca-catalog.json` and `orca-marketplace.json` are no longer read. Environment variables no longer come in an `ORCA_*` spelling: setup scripts (`agent-loft.yaml` and a task folder's companion repositories) get only `AGENT_LOFT_ROOT_PATH`, `AGENT_LOFT_WORKTREE_PATH` and `AGENT_LOFT_WORKSPACE_NAME`; ephemeral VM recipes get only the `AGENT_LOFT_*` names such as `AGENT_LOFT_VM_MODE` and `AGENT_LOFT_REPO_URL`, not `ORCA_VM_MODE`, `ORCA_REPO_URL`, `ORCA_VERSION` and the rest; override and debug switches you set by hand (such as `ORCA_SYSTEM_SSH_PATH`, `ORCA_UNZIP_BIN`, `ORCA_USE_RUST_PTY_HOST`, `ORCA_DAEMON_MAX_HOST_TERMINALS` and `ORCA_DISABLE_GPU`) are read only as `AGENT_LOFT_*`. Replace `ORCA_` with `AGENT_LOFT_` in your scripts and environment. On Windows the portable package no longer ships upstream's `resources\bin\orca.cmd`; use `agent-loft.exe`; from 1.8.0 `orca.exe` is gone too, so scripts, aliases and saved resume commands that call `orca` or `orca-ide` (on Linux too) must use `agent-loft`. Stored automation prompts, settings commands and repository hook scripts are rewritten at first start; your own scripts and links are not. `%LOCALAPPDATA%\Orca` and the `Orca.*` file associations belong to an upstream Orca installed on the same PC; Agent Loft neither reads nor removes them.

Upgrading to 1.8.1: adds the multi-floor Living Pixel Tower and the sidebar Office workspace (automatic group and roster sync), and fixes bundled plugin upgrades and invalid-plugin UI. Existing 1.8.0 profiles work as-is with no extra migration.

Upgrading to 1.8.2: syncs Living Pixel Tower animations with Office group turns, multi-hop worker chains, tabless live activity cards, and Commander Board activity; isolates paired-HUB host ownership; gives explicit turn failure/cancellation precedence; and ranks active-task states as `needs-input > waiting > running`. Existing 1.8.1 profiles work as-is with no extra migration.
