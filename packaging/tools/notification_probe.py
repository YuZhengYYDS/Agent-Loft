"""Build the upstream read-only UNUserNotificationCenter probe for this bundle."""
import plistlib
import subprocess as sp

EXECUTABLE = "agent-loft-notification-status"


def verify(path, identifier):
    sp.run(["codesign", "--verify", "--all-architectures", "--strict", path], check=True)
    arches = sp.check_output(["lipo", "-archs", path], text=True).split()
    if set(arches) != {"arm64", "x86_64"}:
        raise ValueError(f"Unexpected notification probe architectures: {arches}")
    for arch in arches:
        details = sp.check_output(["codesign", "-d", "--arch", arch, "-vv", path],
                                  stderr=sp.STDOUT, text=True)
        if f"Identifier={identifier}" not in details.splitlines():
            raise ValueError(f"Unexpected {arch} notification probe signing identifier")
        xml = sp.check_output(["otool", "-arch", arch, "-X", "-P", path])
        if plistlib.loads(xml.strip(b"\0\n"))["CFBundleIdentifier"] != identifier:
            raise ValueError(f"Unexpected {arch} notification probe plist identifier")


def install(core, macos, identifier):
    # The pinned source archive supplies both the Swift file and universal build script.
    # Remove the staged runtime copy first so a skipped build can never reuse it.
    target = macos / EXECUTABLE
    target.unlink(missing_ok=True)
    sp.run(["node", core / "config/scripts/native-build/macos/build-notification-status-macos.mjs",
            "--bundle-id", identifier, "--output", target], cwd=core, check=True)
    sp.run(["codesign", "--force", "--sign", "-", "--timestamp=none",
            "--identifier", identifier, target], check=True)
    verify(target, identifier)
