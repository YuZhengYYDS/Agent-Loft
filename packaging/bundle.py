"""Assemble the signed Agent Loft Mac application in an isolated staging directory."""
import json
import os
import plistlib
import shutil
import subprocess as sp
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
NAME = "Agent Loft"
APP_ID = "com.yuzheng.agentloft.studio"
PRODUCT_VERSION = json.loads((ROOT / "packaging/product.json").read_text())["version"]


def profile_name(trial):
    # Patch upgrades must keep the existing trial user-data directory.
    return f"{NAME} 1.6.0 Trial" if trial else NAME


def bundle_id(trial):
    return APP_ID + (".trial" if trial else "")


def verify_desktop_payload(root):
    """Reject mobile assets and installers without dropping shared desktop protocol code."""
    for path in root.rglob("*"):
        name = path.name.lower()
        if (name == "mobile-web" or name.startswith("mobile-web.") or
                name.endswith((".aab", ".apk", ".apks", ".xapk", ".ipa"))):
            raise ValueError(f"Unexpected mobile payload in desktop build: {path}")


def rename_executable(contents, info):
    before = info["CFBundleExecutable"]
    after = before.replace("Orca", NAME, 1)
    (contents / "MacOS" / before).rename(contents / "MacOS" / after)
    info["CFBundleExecutable"] = after
    info["CFBundleShortVersionString"] = info["CFBundleVersion"] = PRODUCT_VERSION
    # Both the main app and its Electron helpers can request access to user folders.
    for key, value in info.items():
        if key.endswith("UsageDescription") and isinstance(value, str):
            info[key] = value.replace("Orca", NAME)


def name_helpers(contents, app_id):
    for helper in (contents / "Frameworks").glob("Orca Helper*.app"):
        plist = helper / "Contents/Info.plist"
        info = plistlib.loads(plist.read_bytes())
        rename_executable(helper / "Contents", info)
        info["CFBundleIdentifier"] = info["CFBundleIdentifier"].replace("com.stablyai.orca", app_id)
        info["CFBundleName"] = info["CFBundleExecutable"]
        info["CFBundleDisplayName"] = info["CFBundleExecutable"]
        plist.write_bytes(plistlib.dumps(info))
        renamed = helper.rename(helper.with_name(helper.name.replace("Orca", NAME, 1)))
        sp.run(["codesign", "--force", "--sign", "-", "--timestamp=none", renamed], check=True)


UPSTREAM_HELPERS = ("Orca Menu Bar.app", "Orca Computer Use.app")

# Native helpers from the signed runtime, renamed so no process or file in the bundle says orca.
NATIVE_RENAMES = (
    *((f"MacOS/orca-{name}", f"MacOS/agent-loft-{name}") for name in (
        "keyboard-layout", "notification-status", "process-footprint", "provider-exec", "socket-owner")),
    *((f"Resources/bin/orca-{name}", f"Resources/bin/agent-loft-{name}") for name in ("sidecar", "terminal-host")),
    *((f"Resources/orca_{name}.node", f"Resources/agent_loft_{name}.node") for name in (
        "history_swipe", "menu_dead_key", "shipit_scheduling")),
)


def rename_native_helpers(contents):
    """Signatures of standalone Mach-O files do not depend on their file names."""
    for old, new in NATIVE_RENAMES:
        (contents / old).rename(contents / new)
    left = sorted(str(p.relative_to(contents)) for folder, pattern in (
        ("MacOS", "orca[-_]*"), ("Resources/bin", "orca[-_]*"), ("Resources", "orca_*.node"))
        for p in (contents / folder).glob(pattern))
    if left:
        raise ValueError(f"Unrenamed native helpers: {left}")


def replace_native_helpers(resources, scratch, trial=False):
    """Only ship helpers built from this prepared source in private staging."""
    sys.path.insert(0, str(ROOT / "packaging/tools"))
    import build_native_helpers as helpers

    folder = scratch / "native-helpers"
    helpers.build_helpers(folder)
    for name in UPSTREAM_HELPERS:
        if not (resources / name).is_dir():
            raise FileNotFoundError(f"Signed runtime has no {name}; review the helper swap")
        shutil.rmtree(resources / name)
    for helper in helpers.registered_helpers(trial):
        built = folder / helper["app"]
        info = plistlib.loads((built / "Contents/Info.plist").read_bytes())
        if (info["CFBundleIdentifier"], info["CFBundleShortVersionString"], info["CFBundleExecutable"]) != (
                helper["bundle_id"], PRODUCT_VERSION, helper["executable"]):
            raise ValueError(f"{built} is not the {PRODUCT_VERSION} helper; rebuild it")
        sp.run(["codesign", "--verify", "--deep", "--strict", built], check=True)
        # The outer signature seals these already signed apps without re-signing them.
        sp.run(["ditto", built, resources / helper["app"]], check=True)


def verify_cli(launcher, home):
    expected = PRODUCT_VERSION
    home.mkdir()
    # Never let a session handoff or a profile runtime mask a broken bundle.
    env = {
        "HOME": str(home),
        "PATH": "/usr/bin:/bin:/usr/sbin:/sbin",
        "AGENT_LOFT_BACKGROUND_LAUNCH": "1",
        "AGENT_LOFT_DISABLE_BUN_AOT_RUNTIME": "1",
        "ORCA_BACKGROUND_LAUNCH": "1",
        "ORCA_DISABLE_BUN_AOT_RUNTIME": "1",
    }
    actual = sp.check_output([launcher, "--version"], env=env, cwd=home, timeout=30)
    if actual != (expected + "\n").encode():
        raise ValueError(f"Expected Agent Loft CLI {expected}, got {actual!r}")


def bundle(original, destination, *, trial=False, helper_source=None):
    # Strip the phone client before rebuilding the desktop server manifest.
    import mobile_web
    import loft_resources

    if destination.exists():
        raise FileExistsError(destination)
    destination.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="loft-mac-", dir=destination.parent) as stage:
        scratch = Path(stage)
        app = scratch / (NAME + ".app")
        sp.run(["ditto", original, app], check=True)
        contents = app / "Contents"
        resources = contents / "Resources"
        core = ROOT / ".loft-core"
        mobile_web.prepare_mobile_web(resources, core)
        loft_resources.prepare_loft_resources(resources, core)
        loft_resources.rename_workspace_packages(resources, core)
        loft_resources.prepare_loft_server_template(resources, core)
        archive_hash = sp.check_output([
            "node", ROOT / "packaging/package.cjs", resources, scratch / "asar"
        ], text=True).strip()
        if len(archive_hash) != 64:
            raise ValueError("Unexpected asar digest")
        verify_desktop_payload(resources)
        from vault.build import compile_vault
        compile_vault(core, scratch, resources)
        plist = contents / "Info.plist"
        info = plistlib.loads(plist.read_bytes())
        info["CFBundleName"] = info["CFBundleDisplayName"] = NAME
        rename_executable(contents, info)
        app_id = bundle_id(trial)
        name_helpers(contents, app_id)
        rename_native_helpers(contents)
        from tools import notification_probe
        notification_probe.install(core, contents / "MacOS", app_id)
        if trial:
            replace_native_helpers(resources, scratch, trial)
        else:
            sys.path.insert(0, str(ROOT / "packaging/tools"))
            import pinned_helpers
            pinned_helpers.install(helper_source, resources)
            for name in UPSTREAM_HELPERS:
                shutil.rmtree(resources / name)
        # The local signature cannot claim the upstream helper's macOS privacy grants.
        agents = contents / "Helpers/Orca Agents.app"
        if agents.exists():
            shutil.rmtree(agents)
        # The signed runtime's launcher still targets the upstream executable and helper.
        launcher = resources / "bin/agent-loft"
        shutil.copyfile(ROOT / "packaging/macos-cli", launcher)
        launcher.chmod(0o755)
        # The orca command was removed in 1.7.0; drop the runtime's upstream launcher too.
        launcher.with_name("orca").unlink(missing_ok=True)
        if trial:
            (resources / "agent-loft-trial").write_text(profile_name(True) + "\n")
        info["CFBundleIdentifier"] = app_id
        info["NSHumanReadableCopyright"] = "Agent Loft contributors. Built on Orca © 2026 Lovecast Inc."
        for key in ("CFBundleDocumentTypes", "CFBundleURLTypes", "UTExportedTypeDeclarations"):
            info.pop(key, None)
        info["ElectronAsarIntegrity"]["Resources/app.asar"]["hash"] = archive_hash
        plist.write_bytes(plistlib.dumps(info))
        shutil.copyfile(ROOT / "packaging/AppIcon.icns", resources / info["CFBundleIconFile"])
        for path in [ROOT / "packaging/LICENSE", ROOT / "packaging/ORCA-LICENSE"]:
            shutil.copy2(path, resources / path.name)
        (resources / "app-update.yml").unlink(missing_ok=True)
        # Upstream V8 cache for upstream main-runtime.js; the Windows package leaves it out too.
        if (resources / "node-compile-cache").exists():
            shutil.rmtree(resources / "node-compile-cache")
        metadata = resources / "orca-local-build.json"
        record = json.loads(metadata.read_text())
        record.update(appId=app_id, version=PRODUCT_VERSION,
                      buildId=f"{PRODUCT_VERSION}-{record['commit']}-{record['architecture']}")
        metadata.write_text(json.dumps(record, indent=2) + "\n")
        sp.run(["codesign", "--force", "--sign", "-", "--timestamp=none", app], check=True)
        sp.run(["codesign", "--verify", "--strict", "--deep", app], check=True)
        if not trial:
            pinned_helpers.verify(resources)
        notification_probe.verify(contents / "MacOS" / notification_probe.EXECUTABLE, app_id)
        verify_cli(launcher, scratch / "cli-home")
        if os.path.lexists(launcher.with_name("orca")):
            raise ValueError("The removed orca launcher is still in Resources/bin")
        app.rename(destination)
    print(destination)


if __name__ == "__main__":
    bundle(Path(sys.argv[1]).resolve(), Path(sys.argv[2]).resolve(), helper_source=Path(sys.argv[3]))
