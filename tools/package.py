"""Build Agent Loft release archives. Uses only the Python standard library."""

import argparse
from hashlib import sha256
import io
import os
from pathlib import Path
import plistlib
import shutil
import subprocess
import tempfile
from urllib.request import urlopen
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / "dist"
with (ROOT / "native/Info.plist").open("rb") as info:
    VERSION = plistlib.load(info)["CFBundleShortVersionString"]
PREFIX = f"Agent-Loft-{VERSION}"
PYTHON_URL = "https://www.python.org/ftp/python/3.14.11/python-3.14.11-embed-amd64.zip"
PYTHON_SHA256 = "52b9775fe08eb7344068fb2ea161482cd78fdccbbe921603271cd60aaaec5964"


def windows(local):
    if local:
        data = local.read_bytes()
    else:
        with urlopen(PYTHON_URL, timeout=120) as response:
            data = response.read()
    if sha256(data).hexdigest() != PYTHON_SHA256:
        raise SystemExit("Incorrect CPython archive hash")
    target = DIST / f"{PREFIX}-Windows-x64.zip"
    files = [
        "Start.cmd", "launch.py", "desk.py", "server.py", "runner.py", "model_catalog.py", "relay",
        "README.md", "README.en.md", "LICENSE",
        "studio/README.md", "studio/ORCA-LICENSE", "studio/upstream.json", "studio/preview/workbench.png",
    ]
    for name in ("office", "chat", "loop", "report"):
        files.extend([f"preview/{name}.png", f"preview/{name}-en.png"])
    for pattern in ("web/*.js", "web/*.html", "web/*.css", "web/img/*.svg", "licenses/*"):
        files.extend(sorted(p.relative_to(ROOT).as_posix() for p in ROOT.glob(pattern) if not p.name.startswith(".")))
    with ZipFile(target, "w") as archive:
        def add(name, content):
            entry = ZipInfo("Agent Loft/" + name)
            entry.create_system = 0
            entry.external_attr = 0x20
            archive.writestr(entry, content, compress_type=ZIP_DEFLATED, compresslevel=9)

        for name in files:
            content = (ROOT / name).read_bytes()
            if name == "Start.cmd":
                content = content.replace(b"\r\n", b"\n").replace(b"\n", b"\r\n")
            add(name, content)
        with ZipFile(io.BytesIO(data)) as runtime:
            for name in runtime.namelist():
                content = runtime.read(name)
                if name == "python314._pth":
                    # Keep isolated mode. Add only the bundled backend to sys.path.
                    content += b"\r\n..\r\n"
                add("runtime/" + name, content)
    return [target]


def macos():
    env = dict(os.environ, COPYFILE_DISABLE="1")
    subprocess.run(["bash", "native/build.sh"], cwd=ROOT, env=env, check=True)
    output = []
    for arch in ("arm64", "x86_64"):
        target = DIST / f"{PREFIX}-macOS-{arch}.zip"
        with tempfile.TemporaryDirectory() as temp:
            app = Path(temp) / "Agent Loft.app"
            binary = Path("Contents/MacOS/AgentLoft")
            original = ROOT / app.name
            shutil.copytree(original, app, copy_function=shutil.copy)
            for args in (
                ["xcrun", "lipo", original / binary, "-thin", arch, "-output", app / binary],
                ["codesign", "--force", "--sign", "-", "--timestamp=none", app],
                ["codesign", "--verify", "--strict", "--deep", app],
                ["ditto", "-c", "-k", "--keepParent", "--norsrc", "--noextattr", app, target],
            ):
                subprocess.run(args, env=env, check=True)
        output.append(target)
    return output


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("target", choices=("windows", "macos", "all"))
    parser.add_argument("--runtime", type=Path, help="Cached, unmodified CPython Windows embed ZIP")
    args = parser.parse_args()
    DIST.mkdir(exist_ok=True)
    paths = []
    if args.target in ("windows", "all"):
        paths.extend(windows(args.runtime))
    if args.target in ("macos", "all"):
        paths.extend(macos())
    checksums = ""
    for path in sorted(paths):
        with ZipFile(path) as package:
            error = package.testzip()
            if error:
                raise SystemExit(f"Corrupt file in archive: {error}")
        checksums += f"{sha256(path.read_bytes()).hexdigest()}  {path.name}\n"
    print(checksums, end="")
    if args.target == "all":
        (DIST / "SHA256SUMS.txt").write_bytes(checksums.encode("ascii"))


if __name__ == "__main__":
    main()
