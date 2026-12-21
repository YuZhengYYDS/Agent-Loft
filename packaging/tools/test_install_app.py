"""macOS integration test with throwaway dummy bundles. Run with python3 packaging/tools/test_install_app.py.

Not a unittest case on purpose: it launches dummy apps, so the packaging/tools discovery run skips it.
"""
import os
from pathlib import Path
import plistlib
import re
import subprocess
import tempfile
import time
import uuid


def run(*args):
    return subprocess.check_output(args, text=True).strip()


def wait(predicate):
    for _ in range(200):
        if predicate():
            return
        time.sleep(.1)
    raise AssertionError("timed out")


def test_install_app():
    with tempfile.TemporaryDirectory(prefix="loft-test-") as root:
        base = Path(root).resolve()
        identifier = "com.example.loft-install-test." + uuid.uuid4().hex
        target = base / "Preview/Agent Loft.app"
        trash = base / "Trash"
        trash.mkdir()
        marker = base / "ready"
        refuse = base / "refuse"
        src = base / "dummy.m"
        src.write_text('''
#import <Cocoa/Cocoa.h>
@interface Delegate : NSObject <NSApplicationDelegate>
@end
@implementation Delegate
- (void)applicationDidFinishLaunching:(NSNotification *)note {
    [@"ready" writeToFile:@"MARKER" atomically:YES encoding:NSUTF8StringEncoding error:nil];
}
- (NSApplicationTerminateReply)applicationShouldTerminate:(NSApplication *)app {
    if ([[NSFileManager defaultManager] fileExistsAtPath:@"REFUSE"]) return NSTerminateCancel;
    [[NSFileManager defaultManager] removeItemAtPath:@"MARKER" error:nil];
    return NSTerminateNow;
}
@end
int main(void) {
    @autoreleasepool {
        NSApplication *app = [NSApplication sharedApplication];
        Delegate *delegate = [Delegate new];
        app.delegate = delegate;
        [app run];
    }
}
'''.replace("MARKER", str(marker)).replace("REFUSE", str(refuse)))
        run("clang", "-framework", "Cocoa", src, "-o", base / "Dummy")

        def build(app, version, helper=False, helper_version="1.0"):
            contents = app / "Contents"
            (contents / "MacOS").mkdir(parents=True)
            run("ditto", base / "Dummy", contents / "MacOS/Dummy")
            (contents / "Info.plist").write_bytes(plistlib.dumps(dict(
                CFBundleIdentifier=identifier + (".computer-use" if helper else ""),
                CFBundleExecutable="Dummy", CFBundlePackageType="APPL",
                CFBundleVersion=version, CFBundleShortVersionString=version, LSUIElement=True)))
            if not helper:
                cli = contents / "Resources/bin/agent-loft"
                cli.parent.mkdir(parents=True)
                cli.write_text(f'#!/bin/sh\nif [ "$1" = --version ]; then echo "Agent Loft {version}"; else echo dummy-permissions; fi\n')
                cli.chmod(0o755)
                build(contents / "Resources/Agent Loft Computer Use.app", helper_version, True)
            run("codesign", "--force", "--sign", "-", app)

        build(target, "1.0")
        source = base / "release/Agent Loft.app"
        build(source, "2.0")
        archive = base / "release.zip"
        run("ditto", "-c", "-k", "--keepParent", source, archive)
        run("xattr", "-w", "com.apple.quarantine", "0081;60000000;Test;", archive)
        clash = trash / "Agent Loft 1.0.app"
        clash.mkdir()

        def invoke(*args, answers="", fail=False):
            # Always test launchd, including from terminals outside Agent Loft.
            env = dict(os.environ, AGENT_LOFT_TERMINAL_HANDLE="test", LOFT_INSTALL_TRASH=str(trash),
                       LOFT_INSTALL_TIMEOUT="3", TMPDIR=str(base))
            result = subprocess.run([Path(__file__).with_name("install_app.py"), "--target", target,
                                     "--bundle-id", identifier, "--yes", *args],
                                    text=True, capture_output=True, input=answers, env=env)
            print(result.stdout, result.stderr, flush=True)
            assert bool(result.returncode) == fail
            logfile = Path(re.search(r"日志 (.+)", result.stdout)[1])
            if "提交后台" in result.stdout:
                try:
                    wait(lambda: re.search("安装完成|失败", logfile.read_text()))
                finally:
                    print(logfile.read_text(), flush=True)
                wait(lambda: not list(base.glob("loft-install-*")))
                return logfile.read_text()
            return result.stdout

        def pids():
            return [line.split()[0] for line in run("ps", "-axww", "-o", "pid=,comm=").splitlines()
                    if line.endswith(str(target / "Contents/MacOS/Dummy"))]

        try:
            assert "预演结束" in invoke(archive, "--dry-run")
            assert "保留隔离" in invoke(archive, fail=True)
            assert "应用标识不匹配" in invoke(source, "--bundle-id", identifier + ".wrong", fail=True)
            changed = base / "changed/Agent Loft.app"
            build(changed, "3.0", helper_version="2.0")
            assert "辅助功能需重新授权" in invoke(changed, "--dry-run")
            (changed / "Contents/Resources/bin/agent-loft").write_text("tampered")
            assert "codesign 失败" in invoke(changed, fail=True)
            run("open", target)
            wait(marker.exists)
            original = pids()
            assert original
            refuse.touch()
            assert "退出超时" in invoke(source)
            assert pids() == original and not list(trash.glob("* (2).app"))
            refuse.unlink()
            # A separate executable from the app must also block replacement,
            # even after Cocoa has accepted the normal quit event.
            sleeper = target / "Contents/MacOS/Sleeper"
            subprocess.run(["clang", "-x", "c", "-", "-o", sleeper], check=True,
                           input=b"#include <unistd.h>\nint main(void){sleep(30);}")
            with subprocess.Popen([sleeper, "30"]) as child:
                try:
                    output = invoke(source)
                    assert "退出超时" in output and "重新打开原版" in output
                    assert child.poll() is None and not list(trash.glob("* (2).app"))
                    # The quit app is reopened from its original path.
                    wait(marker.exists)
                finally:
                    child.terminate()
            sleeper.unlink()
            output = invoke(archive, answers="y\nn\n")
            assert "dummy-permissions" in output and "CLI 版本 Agent Loft 2.0" in output
            assert "辅助功能" not in output and "重置屏幕录制，请" not in output
            wait(marker.exists)
            assert pids() and pids() != original
            assert "quarantine" in run("xattr", archive) and "quarantine" not in run("xattr", target)
            assert not list(clash.iterdir()) and (trash / "Agent Loft 1.0 (2).app").exists()
            assert "CLI 版本 Agent Loft 1.0" in invoke("--rollback")
            wait(marker.exists)
            assert (trash / "Agent Loft 2.0.app").exists()
            assert not (trash / "Agent Loft 1.0 (2).app").exists()
        finally:
            for pid in pids():
                run("kill", "-TERM", pid)
            wait(lambda: not pids())


if __name__ == "__main__":
    test_install_app()
