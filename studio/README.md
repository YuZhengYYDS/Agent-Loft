# Agent Loft · 开发工作台（v1.6.5）

[English](#english) · [返回项目首页](../README.md)

**Windows x64** 的构建方式、使用说明和验证命令见 [Windows 桌面版](WINDOWS.md)。下文的构建步骤适用于 macOS Apple Silicon。

Agent Loft v1.6.5 是本机优先开发工作台（纯桌面端，不启用云服务、遥测与移动端功能）。打开即可添加本地文件夹或 Git 仓库，在不同工作区（Git worktree）中并行运行智能体对话、终端与事项，在 Git 工作区按 **Ctrl+Shift+G**（Windows）或 **⌘⇧G**（macOS）打开右侧栏 **源代码控制** 查看 Git 差异。新建工作区默认目录为 `~/agent-loft/workspaces`；未自定义时新项目建议放在 `~/agent-loft/projects`（若已配置自定义绝对工作区目录，新项目也会建议使用该自定义目录）。已有工作区与文件不会移动，已登记路径保持不变（若设置此前保存的正好是旧默认值 `~/orca/workspaces`，仅将新建工作区的默认目标更新为 `~/agent-loft/workspaces`）。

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

- **CLI 入口**：打包脚本将 [macos-cli](macos-cli) 安装为应用内的 `Contents/Resources/bin/agent-loft`（主命令为 `agent-loft`，如 `agent-loft --version`、`agent-loft skills get agent-loft-cli`），同时在 v1.6.5 于应用包内保留 `Contents/Resources/bin/orca` 符号链接兼容入口（与 `orca-*` 旧技能名一并计划于 **v1.7.0** 移除）。在应用设置中可将 `agent-loft` 注册到 `PATH`（普通终端能否直接裸用 `orca` 取决于该别名是否已在 `PATH` 中）；启动脚本兼容读取 `AGENT_LOFT_*`（优先）与旧 `ORCA_*` 环境变量。
- **签名助手与通知探针**：正式版原样复用已验证的 1.6.1 正式包内的 `Agent Loft Menu Bar.app` 和 `Agent Loft Computer Use.app`，两者版本仍为 1.6.1；macOS 通知授权状态探针 `orca-notification-status` 由 [tools/notification_probe.py](tools/notification_probe.py) 按 Agent Loft Bundle ID 重新编译、临时签名并逐架构校验。主应用、Electron Helpers 和 CLI 为 1.6.5。
- **本机凭据模块**：打包脚本通过 [vault/build.py](vault/build.py) 用 Xcode 命令行工具中的 clang 和 swiftc 将 [vault/](vault/) 编译为 `Contents/Resources/LoftVault.node` 并临时签名。存在旧凭据时，它会在首次启动（或显式重试）时以只读方式迁移旧钥匙串凭据，之后应用自身凭据由 `.loft-vault/key` 本机密钥以 AES-256-GCM 加密。
- **电脑操控**：按需授权辅助功能（`Agent Loft Computer Use`）和录屏与系统录音（`Agent Loft`）。对端或令牌校验失败请检查版本和安装路径，勿反复重置授权。录屏与系统录音绑定主应用的临时签名，升级后可能需要重新授权；辅助功能由固定的 1.6.1 电脑操控助手持有，升级后通常可沿用，以实际系统授权为准。升级替换应用后，请按 `⌘Q` 完全退出，再从访达手动打开新版，不要使用应用内重启或让旧版自动重新打开（否则 macOS 可能仍按被替换的旧版核对权限）。已知限制：后台文本区域单击不一定能移动输入光标；要替换整个词，请先双击选中并确认。

## 本机构建

构建管线按顺序应用 [core.patch](core.patch)、编号补丁目录 [patches/](patches/)、品牌替换 [brand.py](brand.py)、资源准备 [loft_resources.py](loft_resources.py) 与去移动端校验 [mobile_web.py](mobile_web.py)，产品版本号由 [product.json](product.json) 控制（v1.6.5 发行目标）。

### v1.6.5 补丁、资源同步与残留校验

- **[patches/83-orca-hazards.patch](patches/83-orca-hazards.patch)**：修复 6 项历史身份与本机边界隐患——Antigravity 对话折叠同时兼容 `[Agent Loft: …]` 与 `[Orca: …]`；通过 [tools/notification_probe.py](tools/notification_probe.py) 以 Agent Loft 标识重建并签名通知探针；移除 macOS 独立浏览器提供程序对 `/Applications/Orca.app` 的回退；企业托管策略优先 Agent Loft Bundle ID 并回退兼容旧 `com.stablyai.orca`，按键长按偏好按 Agent Loft Bundle ID 写入；移除移动端配对 CLI 参数（`pair --mobile`、`serve --mobile-pairing`、`pair mobile`）并保留桌面端配对；过滤 8 个云端 Slack/Webhook Bot 模板并将云端事件建议改为本机触发。
- **[patches/84-loft-rename.patch](patches/84-loft-rename.patch)**：实现 v1.6.5 命名切换与单版本兼容层——主 CLI 为 `agent-loft`（启动模板 `"${AGENT_LOFT_CLI_COMMAND:-agent-loft}"`，兼容旧 `orca` 别名与 `ORCA_CLI_COMMAND`）、8 项内置技能改名 `agent-loft-*` 并保留 `orca-*` 转发壳（计划于 v1.7.0 移除）、内联可视化切至 `agent-loft-native-chat` / `agent-loft-chat-visuals` / `::agent-loft-visual`（保留 `orca-chat-visuals` 与 `::orca-visual` 兼容）、配置与插件清单支持 `agent-loft.yaml` / `agent-loft-plugin.json`（缺失时回退 `orca.yaml` / `orca-plugin.json`，两者并存时优先新文件并告警）、支持 `agent-loft://` / `AGENT_LOFT_*` / `[Agent Loft: …]` / `<agent_loft_context>` / `agent-loft:items` / `agent_loft_session_id:` 双向兼容，并将新建工作区默认路径设为 `~/agent-loft/workspaces`、未自定义时新项目建议目录设为 `~/agent-loft/projects`（自定义绝对工作区目录时沿用该目录，不搬迁已有工作区）。
- **[patches/85-orca-text.patch](patches/85-orca-text.patch)**：清理全部 11 份语言包值（不改键名）与内联回退文案（`agent-loft` CLI 示例、注明保留旧 `orca` 别名的 CLI 注册文案、`agent-loft.yaml` 归档警告文案、中和已下线的 Mobile/Relay/Account 历史键并保留桌面端配对文案），以及主进程/CLI/Preload/共享层非 i18n 报错、内联可视化技能正文与 Bot CLI 帮助文案。
- **`87-cloud-leftovers.patch`**：清理 1.6.5 云端残留——沿用旧规则的 Bot 对话会在下次规则更新时收到身份说明（明确其运行在 Agent Loft、Orca 为旧名）；本版本关闭遥测，正式版不生成诊断包，也不能上传或远程删除，设置里「发送给支持」等按钮已隐藏、隐私页改为显示已停用，普通本机日志照常保留；技能中不再提供已停用云功能的参考（如 `slack-cards`）；移除未启用的云端技能分享代码（保留 `skills installed`）。
- **`89-privacy-disabled-copy.patch`**：修正隐私页加载、读取失败和停用时的显示，更新 11 种语言的说明。正式版关闭遥测和诊断包创建，默认保留本机日志。权限、主进程检查以及开发环境的上传和删除规则不变。
- **资源同步（[loft_resources.py](loft_resources.py)）**：在服务端模板槽位校验前，将品牌化后的 `native-chat-visuals`（`.claude-plugin/plugin.json`、`skills/agent-loft-chat-visuals/SKILL.md` 与旧名转发壳 `skills/orca-chat-visuals/SKILL.md`）同时同步至应用 `Contents/Resources/native-chat-visuals` 与 `orcad-template/native-chat-visuals`，并更新 `orcad-template.json` 中的 `commonSha256`。
- **残留扫描（[tools/check_orca_residue.py](tools/check_orca_residue.py)）**：除上游域名/更新源/协议注册与可见品牌词外，现已将 `ui-orca-command`（提示用户执行或仅注册旧 `orca` 命令）、`unreferenced-orca-locale-key`（仍含旧文案的未引用语言包键）、`main`/`cli`/`preload` 非 i18n 报错文本及双路径 `native-chat-visuals`/技能正文中的 `skill-doc-text` 全部升级为 `must-fix`。白名单（`intended`）严格限定于上游许可与归属声明（[ORCA-LICENSE](ORCA-LICENSE)）、v1.6.5 兼容层（`bin/orca`、`ORCA_*`、`orca-*` 技能、`orca.yaml`/`orca://`/`::orca-visual`/`<orca_context>`/`orca:items`/`orca_session_id:`、历史解析/报错匹配与插件 SDK 符号）以及保留的内部/原生组件（如 `orcad`、`orca-notification-status`、`orca-*.node`、`Squirrel.framework` 与 `orca-*.json` 数据文件）。

离线复现需要 macOS 13.4+ Apple Silicon、Xcode 命令行工具、Python 3.9+、Git、Node.js 24 和一个干净的源码副本。准备好同一 APFS 卷上可信的 1.4.312 依赖镜像（`DEPS` 指向含根目录、process-host 和三个 Windows 原生包的 node_modules 的已准备核心目录），以及 [upstream.json](upstream.json) 锁定的两个归档。此路径不运行 pnpm。

从公开的 v1.6.1–v1.6.4 发行包里取已验证的 1.6.1 助手作为 `--helper-source`：离线解压发行包后，将 `HELPERS` 指向其中的 `Agent Loft.app`。[固定清单](tools/helpers-1.6.1.json) 逐项记录两个助手的完整目录、权限位、文件 SHA-256 和 CDHash。[校验程序](tools/pinned_helpers.py) 在复制前后及外包签名后核验文件树、版本、标识及深度严格签名。输入不符即停止，不会重编、重签助手。请先设置绝对路径变量 `CACHE`、`DEPS`、`HELPERS`，在仓库根目录执行。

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
python3 -B studio/tools/check_orca_residue.py "$app" --expect-version 1.6.5
ditto -c -k --keepParent "$app" "$work/Agent-Loft-1.6.5-macOS-arm64.zip"
```

生成的 `.loft-core/` 由构建脚本管理。更新上游版本或补丁前，请先将该目录移走以保留本地修改。

工作台配置保存在 `~/Library/Application Support/Agent Loft/`，与旧版 v1.5.0 的 `~/Library/Application Support/RelayDesk/` 相互独立。请将其中的 `.loft-vault` 密钥与数据一起备份。各智能体工具使用自己的登录和权限，调用模型时可能向服务商发送项目内容。

本机构建采用临时签名（ad-hoc signing），未经 Apple 公证，仍需手动下载和安装更新；正式默认配置目录的 macOS 桌面版最多每天一次检查公开 GitHub 发行列表（含预发布版，受最多 5 页 / 4 MiB / 10 秒上限约束，失败静默；请求不带令牌、Cookie 或用户信息，但 GitHub 可见网络 IP），发现新版时仅作提示并在点击后打开对应发布页，也可通过菜单或设置手动检查。桌面工作台基于 [Orca v1.4.312](https://github.com/stablyai/orca/tree/v1.4.312)，版本与校验值见 [upstream.json](upstream.json)，上游 MIT 许可声明见 [ORCA-LICENSE](ORCA-LICENSE)。

## English

[Back to English README](../README.en.md)

Agent Loft v1.6.5 is a local-first desktop workbench for macOS Apple Silicon and Windows x64 (desktop-only, with cloud services, telemetry, and mobile components disabled). Add a local folder or Git repository, use separate worktrees for parallel tasks, track items, and press **Ctrl+Shift+G** on Windows or **⌘⇧G** on macOS in Git workspaces to open **Source Control** in the right sidebar and review changes. Select **Pixel office** in the top-left title bar (shown as the Agent Loft icon with tooltip `Agent Loft · Pixel office` in compact or icon-only mode), then click a desk to start a chat, open a terminal, or resume an existing session. New workspaces default to `~/agent-loft/workspaces`, and new projects are suggested under `~/agent-loft/projects` unless a custom absolute workspace directory is configured (in which case that directory is suggested); existing workspaces, files, and registered paths are not moved (if your saved setting previously held the exact old default `~/orca/workspaces`, only the default destination for *new* workspaces updates to `~/agent-loft/workspaces`).

To start a group discussion, create at least two local bots with distinct names and configured models. Choose **Bots → + → New group**, select the members, and create the group. Use `@name` to address one member or `@everyone` to ask everyone. A bot can bring another member into the discussion by mentioning that member in its reply.

See the [Windows x64 guide](WINDOWS.md#english) for the portable ZIP, CLI and credential storage. The following build instructions cover macOS.

### CLI & Native Helpers

- **CLI entrypoint**: The bundler installs [macos-cli](macos-cli) as `Contents/Resources/bin/agent-loft` inside the app bundle (primary command `agent-loft`, e.g., `agent-loft --version`, `agent-loft skills get agent-loft-cli`) and keeps the `Contents/Resources/bin/orca` symlink alias inside the bundle in v1.6.5 (scheduled for removal in **v1.7.0** alongside legacy `orca-*` skill names). Install `agent-loft` onto your `PATH` from app Settings (bare `orca` works in a regular terminal only if that alias is on `PATH`); the launcher reads `AGENT_LOFT_*` first with fallback to legacy `ORCA_*`.
- **Native Swift helpers & notification probe**: Production copies the signed Menu Bar and Computer Use apps from a verified local bundle without recompiling or signing either helper (both remain at 1.6.1). The macOS notification authorization status probe (`orca-notification-status`) is rebuilt, ad-hoc signed, and verified across architectures under the Agent Loft bundle ID by [tools/notification_probe.py](tools/notification_probe.py). The main app, Electron Helpers, and CLI use 1.6.5.
- **Local credential module**: The bundler uses [vault/build.py](vault/build.py) to compile [vault/](vault/) with clang and swiftc from the Xcode Command Line Tools into `Contents/Resources/LoftVault.node` and ad hoc signs it. When legacy credentials exist, it migrates old keychain credentials read-only on the first launch (or on an explicit retry); after that, the app's own credentials are encrypted with AES-256-GCM under the local `.loft-vault/key`.
- **Computer Use** requires Accessibility (`Agent Loft Computer Use`) for UI inspection and Screen & System Audio Recording (`Agent Loft`) for screenshots. Check the running installation for peer or token failures. Avoid resetting permissions repeatedly. Screen & System Audio Recording is tied to the main app’s ad hoc signature and may need a new grant after an update; Accessibility belongs to the pinned 1.6.1 Computer Use helper and normally carries over, subject to actual macOS system permission grants. After replacing the app during an upgrade, fully quit with `⌘Q` and open the new version manually from Finder instead of using an in-app restart or letting the old version relaunch automatically (otherwise macOS may still check permissions against the replaced app bundle). Known limitation: a single click in background text may not reliably move the text cursor; double-click to select a whole word and confirm before replacing it.

### Local Build

The build pipeline applies [core.patch](core.patch) followed by the numbered patches in [patches/](patches/), branding via [brand.py](brand.py), resource staging via [loft_resources.py](loft_resources.py), and desktop-only verification via [mobile_web.py](mobile_web.py), with bundle version configured in [product.json](product.json) (v1.6.5 release target).

#### v1.6.5 Patches, Resource Staging & Residue Verification

- **[patches/83-orca-hazards.patch](patches/83-orca-hazards.patch)**: Fixes 6 legacy identity and local-only hazards — Antigravity transcript folding handles both `[Agent Loft: …]` and `[Orca: …]`; rebuilds and signs the macOS notification status probe under the Agent Loft bundle ID via [tools/notification_probe.py](tools/notification_probe.py); removes the `/Applications/Orca.app` standalone browser fallback on macOS; prefers the Agent Loft bundle ID for managed policies (with fallback to legacy `com.stablyai.orca`) and targets it for key-repeat preferences; removes mobile pairing CLI flags (`pair --mobile`, `serve --mobile-pairing`, `pair mobile`) while keeping desktop pairing; and filters out 8 cloud-only Slack/Webhook bot templates in favor of local triggers.
- **[patches/84-loft-rename.patch](patches/84-loft-rename.patch)**: Implements the v1.6.5 naming transition and one-release compatibility layer — primary `agent-loft` CLI (`"${AGENT_LOFT_CLI_COMMAND:-agent-loft}"`, keeping legacy `orca` alias and `ORCA_CLI_COMMAND`), 8 renamed `agent-loft-*` skills with `orca-*` forwarding stubs (scheduled for removal in v1.7.0), inline visuals moved to `agent-loft-native-chat` / `agent-loft-chat-visuals` / `::agent-loft-visual` (keeping `orca-chat-visuals` and `::orca-visual`), `agent-loft.yaml` / `agent-loft-plugin.json` (falling back to `orca.yaml` / `orca-plugin.json` and preferring/warning on the new file when both exist), dual-read support for `agent-loft://`, `AGENT_LOFT_*`, `[Agent Loft: …]`, `<agent_loft_context>`, `agent-loft:items`, and `agent_loft_session_id:`, and new workspace default `~/agent-loft/workspaces` plus default new-project suggestion `~/agent-loft/projects` (or the configured custom absolute workspace directory) without moving existing workspaces.
- **[patches/85-orca-text.patch](patches/85-orca-text.patch)**: Cleans all 11 locale catalogs (values only, zero key renames) and inline fallbacks (`agent-loft` CLI examples, CLI registration copy noting the legacy `orca` alias, `agent-loft.yaml` archive warning wording, neutralizing retired Mobile/Relay/Account keys while preserving live desktop pairing copy), plus non-i18n main/CLI/preload/shared error strings, inline visual skill prose, and bot CLI help text.
- **`87-cloud-leftovers.patch`**: Removes remaining 1.6.5 cloud leftovers — bot chats with older rules receive a one-time identity clarification on their next rules update (stating they run in Agent Loft and Orca is its former name); telemetry is disabled in this release, so packaged builds do not generate diagnostic bundles and cannot upload or remotely delete them, buttons such as "Send to support" in Settings are hidden, the Privacy page shows diagnostics as disabled, and regular local logs are kept as usual; withholds skill references for disabled cloud features (such as `slack-cards`); and removes unused cloud skill-sharing code (keeping `skills installed`).
- **`89-privacy-disabled-copy.patch`**: Updates the Privacy page during loading, after failed reads and when features are disabled, with revised text in 11 languages. Packaged builds disable telemetry and diagnostic bundle creation while retaining local logs by default. Permissions, main-process checks and development rules for uploads and deletions remain unchanged.
- **Resource staging ([loft_resources.py](loft_resources.py))**: Syncs the branded `native-chat-visuals` files (`.claude-plugin/plugin.json`, `skills/agent-loft-chat-visuals/SKILL.md`, and legacy stub `skills/orca-chat-visuals/SKILL.md`) to both `Contents/Resources/native-chat-visuals` and `orcad-template/native-chat-visuals`, updating `commonSha256` in `orcad-template.json` before server template slot verification.
- **Residue scanner ([tools/check_orca_residue.py](tools/check_orca_residue.py))**: In addition to upstream hosts, update feeds, protocol registration, and visible brand words, must-fix checks now enforce `ui-orca-command` (UI/locale prompting legacy `orca` commands or registration without `agent-loft`), `unreferenced-orca-locale-key` (retired locale keys retaining Orca copy), non-i18n `main`/`cli`/`preload` error text, and `skill-doc-text` across both shipped `native-chat-visuals` paths and bundled skills. The `intended` allowlist is strictly scoped to upstream license/attribution ([ORCA-LICENSE](ORCA-LICENSE)), v1.6.5 compatibility layers (`bin/orca`, `ORCA_*`, `orca-*` skills, `orca.yaml`/`orca://`/`::orca-visual`/`<orca_context>`/`orca:items`/`orca_session_id:`, legacy parsers/error matchers, and plugin SDK symbols), and kept internal/native components (`orcad`, `orca-notification-status`, `orca-*.node`, `Squirrel.framework`, and `orca-*.json` data files).

For an offline build, follow the [commands above](#本机构建) from a fresh checkout on macOS 13.4+ Apple Silicon with Command Line Tools, Git, Python 3.9+ and Node.js 24. Set absolute paths for `CACHE` (both locked archives), `DEPS` (trusted prepared 1.4.312 core on the same APFS volume with all five dependency trees) and `HELPERS` (the extracted `Agent Loft.app` from a published v1.6.1–v1.6.4 release archive, providing the verified 1.6.1 helpers for `--helper-source`). The [manifest](tools/helpers-1.6.1.json) pins paths, modes, SHA-256 and CDHash, verified by [pinned_helpers.py](tools/pinned_helpers.py). A mismatch or signature failure stops packaging. Run `python3 -B -m unittest discover -s studio/tools -p 'test_*.py'` to run the studio tool tests. This ad-hoc signed build has no Apple notarization and still requires manual download and installation; packaged macOS builds on the default profile check the public GitHub Releases list (including prereleases, capped at 5 pages / 4 MiB / 10 s, failing silently) at most once a day or manually from the menu/Settings, carrying no token, cookie, or user information (GitHub can still see your network IP), and only open the release page when clicked.

The workbench stores its profile in `~/Library/Application Support/Agent Loft/`, independent of legacy v1.5.0 records in `~/Library/Application Support/RelayDesk/`. Back up its `.loft-vault` key together with the data. Each agent uses its own sign-in and permissions, and model requests may send project content to your provider. The desktop code builds on [Orca v1.4.312](https://github.com/stablyai/orca/tree/v1.4.312) (locked in [upstream.json](upstream.json)) under its [MIT license](ORCA-LICENSE).
