"""Build the Agent Loft desktop app from this source tree.

Exports the tracked files (working-tree content, without packaging/) to a fresh stage outside
this repository, links it as .loft-core, writes the build-time files (packaging/loft_build.py),
compiles it and assembles the app from the locked Orca runtime with packaging/bundle.py.
"""
import json
import os
import platform
import shutil
import subprocess as sp
import sys
import tempfile
from argparse import ArgumentParser
from hashlib import sha256
from pathlib import Path

import loft_build
from bundle import bundle, verify_desktop_payload

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
CORE = ROOT / ".loft-core"
LOCK = json.loads((HERE / "upstream.json").read_text())
CACHE = ROOT / "dist" / "build-cache"
GITHUB = "https://github.com/" + LOCK["repository"]
VERSION = LOCK["version"]


def require(ok, explanation):
    if not ok:
        raise SystemExit(explanation)


def digest(path):
    h = sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def artifact(local, name, url, expected):
    path = local.resolve() if local else CACHE / name
    if not local and not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(dir=path.parent) as folder:
            temp = Path(folder) / name
            sp.run(["curl", "-fLSs", "--retry", "3", "-o", temp, url], check=True)
            require(digest(temp) == expected, f"Download checksum mismatch for {name}")
            temp.rename(path)
    require(path.is_file() and digest(path) == expected, f"Checksum mismatch for {path}")
    return path


def git(*args):
    return sp.check_output(["git", *args], cwd=ROOT)


def tracked_files():
    names = git("ls-files", "-z", "--cached", "--", ".", ":(exclude)packaging").split(b"\0")
    return [os.fsdecode(name) for name in names if name]


def prepare(*, trial=False, stage=None):
    windows = sys.platform == "win32"
    patches = sorted((HERE / "windows").glob("*.patch")) if windows else []
    head = git("rev-parse", "HEAD").decode().strip()
    changes = git("diff", "--binary", "HEAD", "--", ".", ":(exclude)packaging")
    stamp = CORE / ".loft-source"
    signature = f"agent-loft-desktop {head} {sha256(changes).hexdigest()}"
    for patch in patches:
        signature += f"\n{patch.name} {digest(patch)}"
    if trial:
        signature += "\ntrial"
    if CORE.exists():
        require(stamp.is_file() and stamp.read_text() == signature,
                "Move .loft-core and its stage aside to preserve them before preparing the changed source.")
    else:
        require(not CORE.is_symlink(), "Remove the dangling .loft-core link first.")
        # A stage below this repository resolves the repository's own tsconfig.json while
        # bundling electron.vite.config.ts and fails. Keep it beside the repository instead.
        stage = (stage or ROOT.parent / (ROOT.name + "-stage")).absolute()
        require(not stage.exists() and not stage.resolve().is_relative_to(ROOT.resolve()),
                f"Choose a new --stage outside this repository: {stage}")
        stage.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(prefix="loft-" if windows else "loft-src-", dir=stage.parent) as folder:
            # Match the Windows watcher exclusion while exporting files into a watched parent.
            source = Path(folder) / (CORE.name if windows else "source")
            for name in tracked_files():
                origin = ROOT / name
                if not os.path.lexists(origin):
                    continue  # deleted in the working tree
                target = source / name
                target.parent.mkdir(parents=True, exist_ok=True)
                if origin.is_symlink():
                    os.symlink(os.readlink(origin), target)
                else:
                    shutil.copy2(origin, target)
            require((source / "LICENSE").read_bytes() == (HERE / "ORCA-LICENSE").read_bytes(),
                    "Unexpected source license")
            # Windows-only changes stay patches on top of this tree. Keep git from treating
            # the stage as part of a repository.
            env = dict(os.environ, GIT_CEILING_DIRECTORIES=folder)
            for patch in patches:
                sp.run(["git", "apply", "--whitespace=nowarn", patch], cwd=source, env=env, check=True)
            source.rename(stage)
        if windows:
            import _winapi
            _winapi.CreateJunction(str(stage), str(CORE))  # symlinks need extra rights on Windows
        else:
            CORE.symlink_to(stage, target_is_directory=True)
        stamp.write_text(signature)
    loft_build.write(CORE, trial=trial)


def compile_app(offline_deps=None):
    # Windows keeps the junction in the working directory; build tools compare it with real module paths.
    core = CORE.resolve()
    env = dict(os.environ, CI="true", HUSKY="0", AGENT_LOFT_BACKGROUND_LAUNCH="1", ORCA_BACKGROUND_LAUNCH="1")
    for name in ("ORCA_POSTHOG_WRITE_KEY", "ORCA_BUILD_IDENTITY", "ORCA_DIAGNOSTICS_TOKEN_URL"):
        env.pop(name, None)
        env.pop(name.replace("ORCA_", "AGENT_LOFT_"), None)

    def run(*args):
        sp.run(args, cwd=core, env=env, check=True)

    if offline_deps:
        require(sp.check_output(["node", "-p", "process.versions.node.split('.')[0]"], text=True).strip() == "24",
                "Node 24 required")
        env.update(COREPACK_ENABLE_NETWORK="0", npm_config_offline="true", AGENT_LOFT_CLI_BUILD_COMPILER="tsrs", ORCA_CLI_BUILD_COMPILER="tsrs")
        for folder in ("node_modules", "src/packages/process-host/node_modules",
                       "native/windows-registry/node_modules", "native/windows-notifications/node_modules",
                       "native/windows-security/node_modules"):
            destination = CORE / folder
            require(not destination.exists(), f"Expected a fresh dependency destination: {destination}")
            sp.run(["cp", "-cR", offline_deps.resolve() / folder, destination], check=True)
        sp.run(["node", "--import", "tsx", "--conditions=orca-source", "scripts/build-dist.mjs"],
               cwd=core / "src/packages/process-host", env=env, check=True)
        run("node", "config/scripts/localization/catalog-validation/generate-runtime-required-english-catalog.mjs",
            "--fix")
        run("node", "config/scripts/cli-build/build-cli.mjs")
        run("node", "config/scripts/cli-build/verify-cli-bin.mjs", "--fix-executable", "--fix-package-json")
        for project in ("cli", "tc.web", "node"):
            run("node", "config/scripts/typecheck/project-execution/run-typecheck-projects-in-parallel.mjs",
                f"--project=config/tsconfig.{project}.json", "--compiler=tsrs")
        run("node", "node_modules/electron-vite/bin/electron-vite.js", "build")
        verify_desktop_payload(CORE / "out")
        return

    pnpm = shutil.which(os.environ.get("LOFT_PNPM", "pnpm"))
    if not pnpm or not shutil.which("node"):
        raise SystemExit("Install Node 24 and pnpm 12.18.0 first.")
    require(sp.check_output(["node", "-p", "process.versions.node.split('.')[0]"], text=True).strip() == "24",
            "Node 24 required")
    require(sp.check_output([pnpm, "-v"], cwd=core, text=True, env=env).strip() == "12.18.0",
            "Use the pnpm version pinned in package.json (12.18.0)")
    run(pnpm, "install", "--ignore-scripts", "--frozen-lockfile")
    if sys.platform == "win32":
        # Oxc can fail to resolve nested tsconfig extends through pnpm junctions on long paths.
        configs = CORE / "config/loft-tsconfig"
        configs.mkdir(exist_ok=True)
        for name in ("tsconfig.json", "tsconfig.node.json", "tsconfig.web.json"):
            shutil.copyfile(CORE / "node_modules/@electron-toolkit/tsconfig" / name, configs / name)
    # Branding and local feature patches change which English defaults the renderer
    # must ship. The upstream generator needs typescript-api, also on cached builds.
    run("node", "config/scripts/localization/catalog-validation/generate-runtime-required-english-catalog.mjs",
        "--fix")
    bun = CORE / "node_modules/bun"
    # Bun's installer moves the optional package binary on the first build.
    if (not (bun / "bin/bun.exe").is_file() or (bun / "bin/bun.exe").stat().st_size < 1024
            or any((CORE / "node_modules/@oven").glob("bun-*/bin/bun"))):
        sp.run(["node", "install.js"], cwd=bun, env=env, check=True)
    if sys.platform == "win32":
        # Use the locked workspace directly. Avoid cmd.exe re-resolving pnpm from PATH.
        env["ORCA_CLI_BUILD_COMPILER"] = "bun"
        # Limit simultaneous Rolldown lookups through the Windows dependency junctions.
        env.setdefault("RAYON_NUM_THREADS", "4")
        sp.run(["node", "--import", "tsx", "--conditions=orca-source", "scripts/build-dist.mjs"],
               cwd=core / "src/packages/process-host", env=env, check=True)
    else:
        run("node", "config/scripts/workspace-package-build/build-workspace-packages.mjs")
    run("node", "config/scripts/cli-build/build-cli.mjs")
    run("node", "config/scripts/cli-build/verify-cli-bin.mjs", "--fix-executable", "--fix-package-json")
    for project in ("tsconfig.tc.web.json", "tsconfig.node.json"):
        run("node", "config/scripts/typecheck/project-execution/run-typecheck-projects-in-parallel.mjs",
            "--project=config/" + project)
    run("node", "node_modules/electron-vite/bin/electron-vite.js", "build")
    verify_desktop_payload(CORE / "out")


def package_windows(installer, output, archive):
    from windows_bundle import bundle_windows
    name = "orca-windows-setup.exe"
    runtime = artifact(installer, name, f"{GITHUB}/releases/download/v{VERSION}/{name}",
                       LOCK["runtime"][name]["sha256"])
    bundle_windows(runtime, output.resolve(), archive)
    if archive:
        checksum = archive.with_name(archive.name + ".sha256")
        with checksum.open("x", encoding="utf-8", newline="\n") as stream:
            stream.write(f"{digest(archive)}  {archive.name}\n")


def main():
    windows = sys.platform == "win32"
    args = ArgumentParser(description=__doc__)
    args.add_argument("--offline-deps", type=Path, help="Trusted local core dependency mirror on the same APFS volume")
    args.add_argument("--helper-source", type=Path, help="Local 1.6.1 production Agent Loft.app with pinned signed helpers")
    args.add_argument("--runtime", type=Path, help="Use the pinned Windows x64 installer or Mac ZIP from disk")
    args.add_argument("--stage", type=Path, help="New build stage outside this repository, linked as .loft-core "
                      "(default: <repository>-stage beside it)")
    args.add_argument("--prepare-only", action="store_true")
    args.add_argument("--compile-only", action="store_true")
    args.add_argument("--trial", action="store_true", help="Isolate the trial bundle ID and default profile")
    args.add_argument("--output", type=Path, default=ROOT / "dist" / ("Agent Loft" if windows else "Agent Loft.app"))
    args.add_argument("--zip", type=Path, help="Also write a Windows x64 archive containing the app directory")
    opts = args.parse_args()
    if windows:
        require(platform.machine().lower() in ("amd64", "x86_64") and sys.maxsize > 2**32,
                "Use Windows x64 with a 64-bit Python interpreter")
        require(not (opts.offline_deps or opts.trial or opts.helper_source),
                "--offline-deps, --trial and --helper-source are Mac-only options")
        if not opts.prepare_only:
            require(sp.check_output(["node", "-p", "process.arch"], text=True).strip() == "x64",
                    "Install Node 24 for Windows x64")
    if opts.zip:
        require(windows and not (opts.compile_only or opts.prepare_only),
                "--zip requires a full Windows build")
        checksum = opts.zip.with_name(opts.zip.name + ".sha256")
        require(not opts.zip.exists() and not checksum.exists()
                and not opts.zip.resolve().is_relative_to(opts.output.resolve()),
                "Choose a new ZIP outside the application directory")
    if opts.offline_deps:
        require(opts.prepare_only or opts.compile_only or opts.runtime,
                "Offline packaging requires --runtime")
    if not (opts.prepare_only or opts.compile_only):
        require(windows or sys.platform == "darwin", "Desktop packaging requires Windows x64 or macOS")
        if windows:
            require(shutil.which("cargo"), "Install Rust stable with the x86_64-pc-windows-msvc target")
        elif not opts.trial:
            require(opts.helper_source, "A local --helper-source is required for the production bundle")
            from tools import pinned_helpers
            pinned_helpers.verify(opts.helper_source.resolve() / "Contents/Resources")
        require(not opts.output.exists(), "Choose a new --output path. The existing app will be left in place.")
    prepare(trial=opts.trial, stage=opts.stage)
    if opts.prepare_only:
        return
    compile_app(opts.offline_deps)
    if opts.compile_only:
        return
    if windows:
        package_windows(opts.runtime, opts.output, opts.zip)
        return
    suffix = "-arm64" if platform.machine() == "arm64" else ""
    name = f"Orca-{VERSION}{suffix}-mac.zip"
    runtime = artifact(opts.runtime, name, f"{GITHUB}/releases/download/v{VERSION}/{name}",
                       LOCK["runtime"][name]["sha256"])
    with tempfile.TemporaryDirectory(prefix="loft-runtime-") as folder:
        sp.run(["ditto", "-x", "-k", runtime, folder], check=True)
        app = Path(folder) / "Orca.app"
        sp.run(["codesign", "--verify", "--deep", "--strict", app], check=True)
        bundle(app, opts.output.resolve(), trial=opts.trial, helper_source=opts.helper_source)


if __name__ == "__main__":
    main()
