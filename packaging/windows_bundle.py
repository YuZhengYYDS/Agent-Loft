"""Build the portable Windows x64 desktop from the hash-pinned NSIS payload."""
import os
import re
import shutil
import struct
import subprocess as sp
import tempfile
import time
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

from bundle import NAME, PRODUCT_VERSION, ROOT, verify_desktop_payload
from loft_resources import (
    prepare_loft_resources,
    prepare_loft_server_template,
    rename_workspace_packages,
)

HERE = ROOT / "packaging"
CORE = ROOT / ".loft-core"
TARGET = "x86_64-pc-windows-msvc"
EXE = NAME + ".exe"
NATIVES = (
    "node_modules/@orca/windows-security/build/Release/orca_windows_security.node",
    "node_modules/@orca/windows-registry/build/Release/orca_windows_registry.node",
    "node_modules/@orca/windows-notifications/build/Release/orca_windows_notifications.node",
    "node_modules/node-pty/build/Release/conpty.node",
    "node_modules/@vscode/windows-process-tree/build/Release/windows_process_tree.node",
    "bin/orca-terminal-host.exe",
    "bin/orca-agent-hook.exe",
    "ripgrep/win32-x64/rg.exe",
)


def require_x64(path):
    with path.open("rb") as stream:
        if stream.read(2) != b"MZ":
            raise ValueError(f"Not a PE executable: {path}")
        stream.seek(0x3C)
        offset = stream.read(4)
        if len(offset) != 4:
            raise ValueError(f"Truncated PE executable: {path}")
        stream.seek(struct.unpack("<I", offset)[0])
        if stream.read(6) != b"PE\0\0\x64\x86":
            raise ValueError(f"Expected Windows AMD64: {path}")


def launcher_env_name(name):
    """Until the launcher is rebuilt it reads the frozen 1.7.x spelling of NAME."""
    frozen = (CORE / "src/shared/legacy/orca-persisted-names.ts").read_text(encoding="utf-8")
    match = re.search(rf"^  {name}: '([A-Z_]+)',?$", frozen, re.M)
    if not match:
        raise ValueError(f"No frozen launcher name for {name}")
    return match.group(1)


def build_launcher():
    # Keep the absolute path short for link.exe. Cargo reads the upstream static-CRT flags from cwd.
    target = ROOT / "dist/cargo"
    env = dict(os.environ, AGENT_LOFT_LAUNCHER_VERSION=PRODUCT_VERSION,
               AGENT_LOFT_LAUNCHER_ICON=str(CORE / "resources/build/icon.ico"),
               AGENT_LOFT_LAUNCHER_FILENAME="agent-loft.exe")
    sp.run(["cargo", "build", "--release", "--locked", "--target", TARGET, "--bin", "orca",
            "--target-dir", target], cwd=CORE / "native/windows-cli-launcher", env=env, check=True)
    launcher = target / TARGET / "release/orca.exe"
    require_x64(launcher)
    return launcher


def verify_cli(app, home):
    home.mkdir()
    env = {k: os.environ[k] for k in ("SystemRoot", "ComSpec", "PATH", "PATHEXT") if k in os.environ}
    env.update({k: str(home) for k in ("TEMP", "TMP", "HOME", "USERPROFILE", "APPDATA", "LOCALAPPDATA")})
    env.update(AGENT_LOFT_BACKGROUND_LAUNCH="1", AGENT_LOFT_DISABLE_BUN_AOT_RUNTIME="1")
    env.update({launcher_env_name(name): "1"
                for name in ("AGENT_LOFT_BACKGROUND_LAUNCH", "AGENT_LOFT_DISABLE_BUN_AOT_RUNTIME")})
    for name in ("agent-loft.exe", "orca.exe"):
        launcher = app / "resources/bin" / name
        output = sp.check_output([launcher, "--version"], cwd=home, env=env, timeout=30)
        if output.strip() != PRODUCT_VERSION.encode():
            raise ValueError(f"Unexpected {name} version: {output!r}")


def archive_app(app, archive):
    archive = archive.resolve()
    archive.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=archive.parent) as folder:
        staged = Path(folder) / archive.name
        with ZipFile(staged, "x", ZIP_DEFLATED, compresslevel=6) as out:
            for file in sorted(app.rglob("*")):
                if file.is_file():
                    out.write(file, NAME + "/" + file.relative_to(app).as_posix())
        staged.rename(archive)
    print(archive)


def _publish_app(app, destination):
    # Windows can briefly keep files open after the packaged CLI exits.
    for delay in (0.1, 0.2, 0.4, 0.8, 1.6, 2.0):
        try:
            app.rename(destination)
            return
        except OSError as error:
            if getattr(error, "winerror", None) not in (5, 32, 33) or destination.exists():
                raise
            time.sleep(delay)
    app.rename(destination)


def bundle_windows(runtime, destination, archive=None):
    if destination.exists():
        raise FileExistsError(destination)
    launcher = build_launcher()
    destination.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="loft-win-", dir=destination.parent) as stage:
        scratch = Path(stage)
        app = scratch / NAME
        app.mkdir()
        # Windows bsdtar reads the embedded 7z. Never execute the installer or register its updater.
        sp.run(["tar.exe", "-xf", runtime, "--exclude=resources/app.asar.unpacked/out/mobile-web",
                "--exclude=resources/node-compile-cache", "--exclude=resources/app-update.yml",
                "-C", app], check=True)
        resources = app / "resources"
        require_x64(app / "Orca.exe")
        for relative in NATIVES:
            require_x64(resources / relative)
        verify_desktop_payload(resources)
        prepare_loft_resources(resources, CORE)
        rename_workspace_packages(resources, CORE)
        prepare_loft_server_template(resources, CORE)
        sp.run(["node", HERE / "package.cjs", resources, scratch / "asar"], check=True)
        sp.run(["node", HERE / "windows/brand-exe.cjs", app], check=True)
        require_x64(app / EXE)
        # The orchestration protocol still uses the bare 'orca' resume command.
        for name in ("agent-loft.exe", "orca.exe"):
            shutil.copyfile(launcher, resources / "bin" / name)
        # Upstream's cmd wrapper (it names "the native Orca CLI launcher"); orca.exe wins on PATH anyway.
        (resources / "bin/orca.cmd").unlink()
        for path in (HERE / "LICENSE", HERE / "ORCA-LICENSE"):
            shutil.copyfile(path, resources / path.name)
        verify_desktop_payload(app)
        verify_cli(app, scratch / "cli-home")
        _publish_app(app, destination)
    print(destination)
    if archive:
        archive_app(destination, archive)
