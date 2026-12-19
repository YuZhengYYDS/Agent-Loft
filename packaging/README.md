# Agent Loft desktop · packaging

## 中文

本仓库是 Agent Loft 桌面版源码：Orca v1.4.312 源码（MIT，© Lovecast Inc.），之后每个原补丁、`brand.py` 品牌化结果和像素办公室各为一次提交。`packaging/` 存放构建工具。构建时 `packaging/build.py` 把已跟踪文件（工作区内容，不含 `packaging/`）导出到仓库外的全新目录（`--stage`，默认为仓库旁的 `<仓库名>-stage`），并链接为 `.loft-core`，生成 `src/shared/loft-build.ts`（正式版与试用版只在这个文件上不同，Bundle ID 由 `electron.vite.config.ts` 的 `LOFT_BUNDLE_ID` 注入主进程，见 `loft_build.py`），离线编译后用锁定的 Orca 1.4.312 运行时 ZIP 组装应用（`bundle.py`，行为与旧管线相同）。源码改动后再次构建前，请移走 `.loft-core` 链接及其目录。

macOS 正式版（离线依赖、固定 1.6.1 助手，建议用独立的 HOME/TMPDIR）：

```sh
python3 -B packaging/build.py --runtime "$CACHE/Orca-1.4.312-arm64-mac.zip" \
  --offline-deps "$DEPS" --helper-source "$HELPERS" --output "$work/Agent Loft.app"
codesign --verify --strict --deep "$work/Agent Loft.app"
python3 -B packaging/tools/check_orca_residue.py "$work/Agent Loft.app" --expect-version 1.6.5
```

试用版：`python3 -B packaging/build.py --trial --output "$work/Agent Loft Trial.app"`（不加 `--offline-deps` 时走 pnpm 安装依赖；加 `--offline-deps "$DEPS" --runtime …` 则离线编译，助手从源码构建，不需要 `--helper-source`）。Windows：见 [WINDOWS.md](WINDOWS.md)，`windows/*.patch` 只在 Windows 上叠加。

安装或更新（检查签名、正常退出旧版、旧版移入废纸篓；`--rollback` 回滚，`--dry-run` 预演）：`packaging/tools/install_app.py "$work/Agent Loft.app"`（也接受发布 ZIP，默认目标 `~/Applications/Agent Loft Preview/Agent Loft.app`）。

测试：`python3 -B -m unittest discover -s packaging/tools -p 'test_*.py'`、`python3 -B -m unittest discover -s packaging/tests -p 'test_*.py'`、`node packaging/tools/test_package.cjs`（后两项需已准备的 `.loft-core`）。

## English

This repository holds the Agent Loft desktop source: the Orca v1.4.312 source (MIT, © Lovecast Inc.) followed by one commit per former patch, the `brand.py` output and the pixel office. `packaging/build.py` exports the tracked files (working-tree content, without `packaging/`) to a fresh stage outside the repository (`--stage`, default `<repository>-stage` beside it) linked as `.loft-core`, writes `src/shared/loft-build.ts` (the only file that differs between production and trial; `electron.vite.config.ts` passes its bundle ID to the main process as `LOFT_BUNDLE_ID`, see `loft_build.py`), compiles offline and assembles the app from the locked Orca 1.4.312 runtime ZIP with `bundle.py`, unchanged from the old pipeline. After changing the source, move the `.loft-core` link and its stage aside before the next build.

Production macOS build: the command above (`--runtime`, `--offline-deps`, `--helper-source`, `--output`), preferably with an isolated HOME/TMPDIR. Trial: add `--trial`; without `--offline-deps` it installs dependencies with pnpm, with `--offline-deps` and `--runtime` it compiles offline and builds the helpers from source (no `--helper-source`). Windows: see [WINDOWS.md](WINDOWS.md); `windows/*.patch` are applied on Windows only. Install or update (signature checks, graceful quit, old version moved to the Trash; `--rollback`, `--dry-run`): `packaging/tools/install_app.py "$work/Agent Loft.app"` (also accepts a release ZIP). Tests: the three commands listed above; the installer has its own `python3 packaging/tools/test_install_app.py`.
