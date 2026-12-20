"""Verify the immutable production helpers before and after staging. No rebuild fallback."""
import hashlib
import json
import plistlib
import stat
import subprocess as sp
from pathlib import Path


def manifest(app):
    records = {}
    for path in [app, *sorted(app.rglob("*"))]:
        mode = path.lstat().st_mode
        if stat.S_ISREG(mode):
            digest = hashlib.sha256(path.read_bytes()).hexdigest()
        elif stat.S_ISDIR(mode):
            digest = None
        else:
            raise ValueError(f"Unexpected link or special file in {app}")
        records[str(path.relative_to(app))] = [stat.S_IMODE(mode), digest]
    return records


def verify(resources):
    lock = json.loads(Path(__file__).with_name("helpers-1.6.1.json").read_text())
    for name, suffix in (("Menu Bar", "menu-bar"), ("Computer Use", "computer-use")):
        app = resources / f"Agent Loft {name}.app"
        expected = lock[app.name]
        if app.is_symlink() or manifest(app) != expected["tree"]:
            raise ValueError(f"Unexpected helper tree: {app}")
        info = plistlib.loads((app / "Contents/Info.plist").read_bytes())
        if (info["CFBundleIdentifier"] != "com.yuzheng.agentloft.studio." + suffix
                or info["CFBundleExecutable"] != "agent-loft-" + suffix
                or info["CFBundleShortVersionString"] != "1.6.1" or info["CFBundleVersion"] != "1.6.1"):
            raise ValueError(f"Unexpected helper metadata: {app}")
        sp.run(["codesign", "--verify", "--deep", "--strict", app], check=True)
        details = sp.check_output(["codesign", "-dvvv", app], text=True, stderr=sp.STDOUT)
        if "CDHash=" + expected["cdhash"] not in details.splitlines():
            raise ValueError(f"Unexpected helper identity: {app}")
    return lock.keys()


def install(source, destination):
    if not source:
        raise ValueError("Specify --helper-source with the verified 1.6.1 production .app")
    resources = Path(source).resolve() / "Contents/Resources"
    for name in verify(resources):
        if (destination / name).exists() or (destination / name).is_symlink():
            raise FileExistsError(name)
        sp.run(["ditto", resources / name, destination / name], check=True)
    verify(destination)
