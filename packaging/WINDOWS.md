# Agent Loft 桌面版 · Windows x64

> 仓库已包含桌面源码和品牌资源。`packaging/build.py` 导出当前工作树中的受版本控制文件，在仓库外应用 [Windows 补丁](windows/)。请使用 LF 换行检出源码。
>
> Check out the desktop sources with LF line endings. On Windows, `packaging/build.py` exports tracked files from the working tree and applies the [Windows patches](windows/) outside the repository. A rename stage of 1.8.0 rewrites them too: `node config/scripts/rename/orca-to-loft.mjs apply --stage <c1..c5> --patches` (see the script header).

[English](#english) · [项目首页](../README.md) · [Windows 性能更新与实测](WINDOWS-PERFORMANCE.md)

此构建使用 v1.7.0 的 Electron 工作台，包含像素办公室、项目和 Git 工作区、集成终端、对话及 Bots。目标为 Intel 或 AMD 的 64 位 Windows。Windows ARM64 需要另一套原生依赖。

## 使用便携包

1. 在 PowerShell 执行 `Get-FileHash .\Agent-Loft-1.7.0-Windows-x64.zip -Algorithm SHA256`，与可信构建产出的同名 `.sha256` 文件核对。当前 Windows 包未做 Authenticode 签名，请核对来源和文件完整性。
2. 完整解压至较短的本地路径，打开 `Agent Loft\Agent Loft.exe`。请保留整个文件夹。运行桌面版无需安装 Python、Node、Rust 或 macOS 辅助程序。
3. 安装 Git for Windows 以及计划使用的智能体 CLI，完成各自的登录。在工作台中添加本地目录或 Git 仓库。点击标题栏的「像素办公室」打开办公楼，查看各成员的工位与状态，按 `Ctrl+Shift+G` 打开源代码控制。
4. 可在设置中注册 CLI。`orca.exe` 自 1.8.0 起已删除，脚本请改用 `agent-loft.exe`。若同时安装了 Orca，建议用完整路径调用，避免两个程序的命令互相覆盖。

在解压后的 `Agent Loft` 目录、工作台运行期间，可执行以下检查。

```powershell
.\resources\bin\agent-loft.exe --version
.\resources\bin\agent-loft.exe status --json
.\resources\bin\agent-loft.exe terminal list --json
```

## 配置和更新

- 在首次设置的「系统」模式下可以预览深色或浅色外观。离开外观页后恢复跟随系统。若要固定外观，请选择「深色」或「浅色」模式。
- 使用 Antigravity 对话需要官方 CLI `agy.exe`。若只检测到桌面应用，工作台会提示安装 CLI。默认安装位置为 `%LOCALAPPDATA%\agy\bin\agy.exe`。
- 用户数据保存在 `%APPDATA%\Agent Loft`。可用 `AGENT_LOFT_USER_DATA_PATH` 指定独立的绝对路径。终端宿主可能在 `%LOCALAPPDATA%\Agent Loft` 保留运行副本。便携包仍会在本机保存数据。
- 凭据沿用 AES-256-GCM。Windows 版通过当前用户的 [Windows DPAPI](https://learn.microsoft.com/en-us/windows/win32/api/dpapi/nf-dpapi-cryptprotectdata) 保护随机密钥，并限制 `.loft-vault\key.dpapi` 的访问权限。同一用户下运行的其他程序也可能解密它。迁移机器或账户时请准备重新登录。请勿把 Mac 的 `.loft-vault/key` 复制到 Windows 当作密钥使用。
- 若出现「临时会话」，请退出并检查 Windows 账户、目录访问权限和完整备份。密钥缺失或无法读取时，应用保留原有数据，在隔离目录运行，临时更改不会合并。
- 默认配置下，点击「检查更新」会查询 GitHub 公开发行列表，只提示带有对应 Windows x64 ZIP 的新版本。检查时 GitHub 可以看到你的 IP 地址。应用不会定期检查、下载或安装。更新时请先结束任务并退出旧版本，再解压到新目录。无需运行上游安装程序。macOS 菜单栏、钥匙串迁移及 TCC 权限流程仅适用于 Mac。Windows 使用上游的本机组件，实际电脑操控、WSL 和第三方智能体登录需在目标环境中另行验收。

## 从源码构建

使用 Windows x64、Git、Python 3.9+、Node.js 24 x64、pnpm 12.18.0、Rust stable（MSVC，含 Cargo）、Visual Studio C++ 构建工具和 Windows SDK，确保 `curl.exe` 与 Windows 自带的 `tar.exe` 可用。建议选择较短的工作目录，避免旧版 MSVC 链接器的路径长度限制。首次构建需要访问 GitHub、npm 和 crates.io。

在干净的仓库根目录（先设置 `core.autocrlf false` 再克隆）运行以下 PowerShell 命令。若已安装对应版本的工具，可跳过安装命令。

```powershell
npm install --global pnpm@12.18.0
rustup target add x86_64-pc-windows-msvc
$version = (Get-Content packaging/product.json -Raw | ConvertFrom-Json).version
python -X utf8 -B packaging/build.py --zip "dist/Agent-Loft-$version-Windows-x64.zip"
```

- 构建脚本从 [upstream.json](upstream.json) 读取固定版本和 SHA-256，只解包上游安装程序。可使用 `--runtime <exe>` 传入已缓存的同版安装程序。可用 `LOFT_PNPM` 指定 pnpm 可执行文件。
- 脚本在源码树之上应用 [Windows 补丁](windows/)，编译 CLI、主进程、预加载和渲染页面，重建服务模板和 Windows 启动器，并验证 x64 原生组件、桌面资源和 CLI 版本。图标及 EXE 版本信息来自本项目。
- `dist\Agent Loft` 包含可直接启动的程序。指定 `--zip` 还会生成 ZIP 和对应的校验文件。已有输出不会被覆盖。再次构建请换用新的 `--output` 和 `--zip` 路径。源码或补丁变更后，请先移走生成的 `.loft-core` 目录联接及其指向的仓库外构建目录。默认构建目录为仓库旁的 `<仓库名>-stage`，也可通过 `--stage` 指定。
- [Windows 工作流](../.github/workflows/windows-studio.yml) 可手动触发，也会检查涉及桌面代码的拉取请求。它验证密钥恢复、手动更新提示与 ASAR 打包，解压 ZIP 后在临时配置中启动两次并检查 CLI 通信和像素办公室。测试不要求登录模型服务。构建产物保留 7 天，工作流不会发布 Release。

```powershell
node packaging/tools/test_package.cjs
node packaging/tools/smoke_windows.cjs "dist/Agent Loft"
```

## English

The Windows x64 port uses the v1.7.0 Electron workbench. Verify the ZIP against the trusted build's SHA-256, extract the entire folder, then run `Agent Loft\Agent Loft.exe`. The Windows build is unsigned. Install Git and sign in to each agent CLI you use. The app includes its runtime. Open Source Control with `Ctrl+Shift+G`. Use `resources\bin\agent-loft.exe` directly if your PATH already contains Orca.

In System mode, onboarding previews both looks and follows the OS again when you leave the appearance step. Select Dark or Light to keep a fixed mode. Antigravity chat requires the official `agy.exe` CLI. If only the desktop app is detected, the workbench shows installation guidance.

The profile lives under `%APPDATA%\Agent Loft`. To isolate a profile, set `AGENT_LOFT_USER_DATA_PATH` to an absolute path. Windows protects the AES-256-GCM key in `.loft-vault\key.dpapi` with current-user DPAPI and restricted file permissions. Other processes under your user account may decrypt it. Keep the profile and its key together. A new account or machine may require fresh sign-ins. If the app starts a temporary session, exit and restore the original account, permissions and matching backup. Temporary edits are isolated. On the default profile, Check for updates requests the public GitHub release list and looks for a matching Windows x64 ZIP. GitHub can see your IP address. The Windows build does not schedule checks or install updates. Close the old version and extract the new one manually.

To build, use the PowerShell commands above in a fresh, short checkout path with Python 3.9+, Git, Node 24 x64, pnpm 12.18.0, Rust stable MSVC, Visual Studio C++ Build Tools, Windows SDK, Windows tar and curl. The builder verifies the pinned runtime SHA-256, extracts the installer without launching it and rebuilds the desktop, CLI, server template and native launcher. Pass `--runtime` for a cached installer. Use a fresh output path and move both the generated `.loft-core` junction and its external build stage aside after changing sources or patches. The [workflow](../.github/workflows/windows-studio.yml) tests and archives the ZIP. Windows computer use, WSL and authenticated provider workflows need separate acceptance testing.
