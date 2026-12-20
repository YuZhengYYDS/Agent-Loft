#!/usr/bin/python3
"""Install, update or roll back Agent Loft on macOS."""
# macOS, Python 3.9+ (Xcode Command Line Tools). No third-party modules.
import argparse
import datetime
import fcntl
import json
import os
from pathlib import Path
import plistlib
import re
import shutil
import signal
import subprocess
import sys
import tempfile
import time
import uuid

# Resolve verification, permission and launch tools only from macOS.
os.environ["PATH"] = "/usr/bin:/bin:/usr/sbin:/sbin"

SCRIPT = Path(__file__).resolve()
HOME = Path.home()
DEFAULT_ID = "com.yuzheng.agentloft.studio"
HELPER = "Contents/Resources/Agent Loft Computer Use.app"
CRASHPAD = "Contents/Frameworks/Electron Framework.framework/Helpers/chrome_crashpad_handler"
LOG = None


def log(message):
    for line in str(message).splitlines():
        entry = f"[{datetime.datetime.now():%F %T}] {line}"
        print(entry, flush=True)
        if LOG:
            print(entry, file=LOG, flush=True)


def run(*args, timeout=None):
    result = subprocess.run(args, capture_output=True, text=True, errors="replace",
                            timeout=timeout)
    if result.returncode:
        raise RuntimeError(f"{args[0]} 失败 {result.stderr or result.stdout}")
    return result.stdout.strip()


def confirm(question):
    log(question + " [y/N]")
    return sys.stdin.readline().strip().lower() in ("y", "yes")


def info(app):
    with (app / "Contents/Info.plist").open("rb") as f:
        return plistlib.load(f)


def cdhash(app):
    result = subprocess.run(["codesign", "-dvvv", app], capture_output=True, text=True)
    match = re.search(r"^CDHash=(\w+)$", result.stderr, re.M)
    if result.returncode or not match:
        raise RuntimeError(f"无法读取签名 {app}")
    return match[1]


def inspect_app(app, bundle_id, verify=True):
    if verify:
        log(f"验证签名 {app}")
        run("codesign", "--verify", "--strict", "--deep", app)
    data = info(app)
    if data["CFBundleIdentifier"] != bundle_id:
        raise ValueError(f"应用标识不匹配 {app}")
    version = data["CFBundleShortVersionString"]
    if not re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9.+_-]*", version):
        raise ValueError("版本号无效")
    helper = app / HELPER
    return [version, cdhash(app), cdhash(helper) if helper.exists() else None]


def inside_loft(target):
    if any(k.startswith(("AGENT_LOFT_", "ORCA_")) for k in os.environ):
        return True
    pid = os.getppid()
    while pid > 1:
        parent, executable = run("ps", "-ww", "-p", str(pid), "-o", "ppid=,comm=").split(None, 1)
        if executable.startswith(str(target) + "/") or "/Agent Loft.app/" in executable:
            return True
        pid = int(parent)
    return False


def running(target):
    found = []
    for line in run("ps", "-axww", "-o", "pid=,comm=").splitlines():
        pid, _, path = line.strip().partition(" ")
        path = path.strip()
        if path.startswith(str(target) + "/"):
            found.append((int(pid), path))
    return found


def send(pids, sig):
    for pid in pids:
        try:
            os.kill(pid, sig)
        except ProcessLookupError:
            pass


def stop_crashpad(target, pids):
    # An orphaned crashpad handler can outlive the app for hours and never exit on its own.
    crashpad = str(target / CRASHPAD)
    log(f"只剩崩溃报告进程，结束 {pids}")
    send(pids, signal.SIGTERM)
    for _ in range(10):
        time.sleep(.2)
        left = [pid for pid, path in running(target) if path == crashpad and pid in pids]
        if not left:
            return
    log(f"强制结束 {left}")
    send(left, signal.SIGKILL)


def quit_app(target, timeout):
    log("请求正常退出，等待所有进程结束")
    if running(target):
        # Send the normal quit event only to the instance at this exact path.
        run("osascript", "-l", "JavaScript", "-e", """
ObjC.import('AppKit')
function run(argv) {
    const apps = $.NSWorkspace.sharedWorkspace.runningApplications
    for (let i = 0; i < apps.count; i++) {
        const app = apps.objectAtIndex(i)
        if (app.bundleURL && ObjC.unwrap(app.bundleURL.path) === argv[0])
            app.terminate
    }
}""", target, timeout=timeout)
    crashpad = str(target / CRASHPAD)
    deadline = time.monotonic() + timeout
    while True:
        processes = running(target)
        if processes and all(path == crashpad for _, path in processes):
            stop_crashpad(target, [pid for pid, _ in processes])
            processes = running(target)
        if not processes:
            time.sleep(.4)
            if not running(target):
                return
        if time.monotonic() >= deadline:
            raise RuntimeError(f"退出超时，未替换应用 {[path for _, path in processes]}")
        time.sleep(.3)


def newest(trash, bundle_id):
    candidates = []
    for path in trash.glob("Agent Loft [0-9]*.app"):
        if path.is_symlink() or not path.is_dir():
            continue
        try:
            data = info(path)
            name = re.escape("Agent Loft " + data["CFBundleShortVersionString"])
            if (data["CFBundleIdentifier"] == bundle_id and
                    re.fullmatch(name + r"(?: \(\d+\))?\.app", path.name)):
                candidates.append(path)
        except (OSError, KeyError, plistlib.InvalidFileException):
            continue
    if not candidates:
        raise ValueError("废纸篓中没有可回滚版本")
    return max(candidates, key=lambda p: p.stat().st_ctime_ns)


def archive(target, trash, version):
    number = 1
    while True:
        suffix = "" if number == 1 else f" ({number})"
        backup = trash / f"Agent Loft {version}{suffix}.app"
        if not os.path.lexists(backup):
            break
        number += 1
    log(f"旧版移至 {backup}")
    target.rename(backup)
    return backup


def install(target, trash, staged, old, new, reset, timeout, bundle_id, restore):
    # Serialize the check/quit/swap across concurrent installer invocations.
    with (target.parent / f".{target.name}.install.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        replace_app(target, trash, staged, old, new, timeout, bundle_id)
        finish(target, new, bundle_id, reset, restore)


def replace_app(target, trash, staged, old, new, timeout, bundle_id):
    if inspect_app(staged, bundle_id) != new:
        raise ValueError("待安装版本已变化")
    if (inspect_app(target, bundle_id, False) if target.exists() else None) != old:
        raise ValueError("目标版本已变化")
    if staged.stat().st_dev != target.parent.stat().st_dev:
        raise ValueError("暂存目录与目标必须位于同一卷")
    backup = None
    if old:
        trash.mkdir(parents=True, exist_ok=True)
        if trash.stat().st_dev != target.stat().st_dev:
            raise ValueError("目标与废纸篓必须位于同一卷")
    try:
        if old:
            quit_app(target, timeout)
            backup = archive(target, trash, old[0])
        try:
            log(f"安装到 {target}")
            staged.rename(target)
            if inspect_app(target, bundle_id) != new:
                raise ValueError("安装后签名不匹配")
        except Exception:
            if target.exists() and not staged.exists():
                target.rename(staged)
            if backup:
                backup.rename(target)
                backup = None
                log("已恢复原版")
            raise
    except Exception:
        # Only reopen once the original is back at the target path.
        if old and backup is None:
            reopen(target)
        raise


def reopen(target):
    try:
        main = str(target / "Contents/MacOS" / info(target)["CFBundleExecutable"])
        if any(path == main for _, path in running(target)):
            return
        log(f"重新打开原版 {target}")
        run("open", target)
    except Exception as exc:
        log(f"重新打开原版失败 {exc}")


def finish(target, new, bundle_id, reset, restore):
    if restore:
        # A quarantined rollback was copied to staging before clearing attributes.
        log(f"保留隔离的原件 {restore}")
    if reset:
        log("重置屏幕录制，请重新授权")
        try:
            run("tccutil", "reset", "ScreenCapture", bundle_id)
        except RuntimeError as exc:
            log(exc)
            reset = False
    log("通过 LaunchServices 启动")
    run("open", target)
    if reset:
        run("open", "x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture")
    cli = target / "Contents/Resources/bin/agent-loft"
    result = run(cli, "--version", timeout=20)
    log(f"CLI 版本 {result}")
    if not re.search(r"(?<![\d.])" + re.escape(new[0]) + r"(?![\w.+-])", result):
        raise ValueError("CLI 版本与应用不符")
    try:
        log(run(cli, "computer", "permissions", timeout=30))
    except (OSError, RuntimeError, subprocess.TimeoutExpired) as exc:
        log(f"权限状态不可用 {exc}")
    log("安装完成")


def worker(folder):
    state = json.loads((folder / "state").read_text())
    for key in ("target", "trash", "staged"):
        state[key] = Path(state[key])
    log("后台安装开始")
    install(**state)


def prepare(args, folder):
    target = args.target.expanduser().absolute()
    if target.is_symlink() or target.suffix != ".app":
        raise ValueError("目标必须是非链接的 .app 路径")
    target = target.resolve()
    trash = Path(os.getenv("LOFT_INSTALL_TRASH", HOME / ".Trash")).resolve()
    source = newest(trash, args.bundle_id) if args.rollback else args.source.expanduser().resolve()
    if trash == target or source == target or target in source.parents or source in target.parents or target in trash.parents:
        raise ValueError("路径冲突")
    quarantined = "com.apple.quarantine" in run("xattr", source).splitlines()
    if source.suffix.lower() == ".zip":
        log("解压发布包")
        unpack = folder / "unpack"
        run("ditto", "-x", "-k", source, unpack)
        apps = list(unpack.rglob("Agent Loft.app"))
        if len(apps) != 1 or apps[0].is_symlink():
            raise ValueError("压缩包须含唯一的 Agent Loft.app")
        source = apps[0]
    quarantined |= "com.apple.quarantine" in run("xattr", source).splitlines()
    if source.suffix != ".app" or not source.is_dir():
        raise ValueError("请输入 .app 或发布 ZIP")
    new = inspect_app(source, args.bundle_id)
    old = inspect_app(target, args.bundle_id, False) if target.exists() else None
    log(f"{target}  {old[0] if old else '未安装'} → {new[0]}")
    changed = old and old[1] != new[1]
    if changed:
        log("主应用签名已变化，屏幕录制需重新授权")
    if old and old[2] != new[2]:
        log("电脑操作助手签名已变化，辅助功能需重新授权")
    if quarantined:
        log("检测到下载隔离属性")
    if args.dry_run:
        log("预演结束，未安装")
        return False
    if args.rollback:
        log(f"回滚来源 {source}")
    if not args.yes and not confirm("继续安装？"):
        raise ValueError("已取消")
    if quarantined and not confirm("信任来源并移除安装副本的隔离属性？"):
        raise ValueError("已取消，保留隔离属性")
    reset = bool(changed and confirm("现在重置屏幕录制？"))
    target.parent.mkdir(parents=True, exist_ok=True)
    staged = source
    if not args.rollback or quarantined:
        staged = folder / "Agent Loft.app"
        log("用 ditto 暂存安装副本")
        run("ditto", source, staged)
        if quarantined:
            run("xattr", "-dr", "com.apple.quarantine", staged)
    state = dict(target=target, trash=trash, staged=staged, old=old, new=new, reset=reset,
                 timeout=int(os.getenv("LOFT_INSTALL_TIMEOUT", "60")), bundle_id=args.bundle_id,
                 restore=source if args.rollback and quarantined else None)
    if not inside_loft(target):
        install(**state)
        return False

    # Copy both program and arguments outside the app. launchd supplies a fresh
    # responsible process and owns the job even after the terminal disappears.
    script = folder / "install_app.py"
    shutil.copyfile(SCRIPT, script)
    (folder / "state").write_text(json.dumps(state, default=str))
    label = "local.loft.install." + uuid.uuid4().hex
    log("提交后台安装，后续请查看日志")
    run("launchctl", "submit", "-l", label, "-o", LOG.name, "-e", LOG.name,
        "--", "/usr/bin/python3", "-I", script, "--worker", label)
    return True


def main():
    global LOG
    if len(sys.argv) == 3 and sys.argv[1] == "--worker":
        folder = SCRIPT.parent
        label = sys.argv[2]
        if not re.fullmatch(r"local\.loft\.install\.[0-9a-f]{32}", label) or not folder.name.startswith("loft-install-"):
            raise ValueError("后台任务参数无效")
        try:
            worker(folder)
        except Exception as error:
            log(f"失败 {error}")
        finally:
            shutil.rmtree(folder, ignore_errors=True)
            # Unregister even on failure so launchd cannot retry a swap.
            os.execl("/bin/launchctl", "launchctl", "remove", label)
    parser = argparse.ArgumentParser(description="安装或回滚 Agent Loft")
    parser.add_argument("source", nargs="?", type=Path)
    parser.add_argument("--target", type=Path, default=HOME / "Applications/Agent Loft Preview/Agent Loft.app")
    parser.add_argument("--bundle-id", default=DEFAULT_ID)
    for flag in ("yes", "dry-run", "rollback"):
        parser.add_argument("--" + flag, action="store_true")
    args = parser.parse_args()
    if bool(args.source) == args.rollback:
        parser.error("请指定应用、ZIP 或 --rollback 三者之一")
    LOG = tempfile.NamedTemporaryFile(mode="a", prefix="loft-", suffix=".log", delete=False)
    log(f"日志 {LOG.name}")
    folder = Path(tempfile.mkdtemp(prefix="loft-install-"))
    detached = False
    try:
        detached = prepare(args, folder)
    finally:
        if not detached:
            shutil.rmtree(folder)


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        log(f"失败 {error}")
        sys.exit(1)
