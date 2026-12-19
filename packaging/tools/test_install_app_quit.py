"""Quit and recovery paths of install_app.py with a faked process table, kill and open."""
import importlib.util
import os
from pathlib import Path
import plistlib
import shutil
import signal
import tempfile
import unittest
from unittest import mock

_path = os.environ.get("PATH")
_spec = importlib.util.spec_from_file_location("install_app", Path(__file__).with_name("install_app.py"))
install_app = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(install_app)
os.environ["PATH"] = _path  # The installer narrows PATH on import.


class FakeMac:
    def __init__(self, target, processes, exits_on_quit=(), ignores_term=()):
        self.target = target
        self.alive = dict(processes)
        self.exits_on_quit = set(exits_on_quit)
        self.ignores_term = set(ignores_term)
        self.signals = []
        self.opened = []
        self.open_error = None

    def run(self, *args, timeout=None):
        if args[0] == "ps":
            return "\n".join(f"  {pid} {path}" for pid, path in self.alive.items())
        if args[0] == "osascript":
            for pid in self.exits_on_quit:
                self.alive.pop(pid, None)
            return ""
        if args[0] == "open":
            self.opened.append(args[1])
            if self.open_error:
                raise RuntimeError(self.open_error)
            return ""
        raise AssertionError(args)

    def kill(self, pid, sig):
        self.signals.append((pid, sig))
        if pid not in self.alive:
            raise ProcessLookupError
        if sig == signal.SIGKILL or pid not in self.ignores_term:
            del self.alive[pid]


class QuitTest(unittest.TestCase):
    def setUp(self):
        root = Path(tempfile.mkdtemp(prefix="loft-quit-test-"))
        self.addCleanup(shutil.rmtree, root)
        self.root = root
        self.target = root / "Preview/Agent Loft.app"
        (self.target / "Contents/MacOS").mkdir(parents=True)
        (self.target / "Contents/Info.plist").write_bytes(plistlib.dumps({"CFBundleExecutable": "Agent Loft"}))
        self.main = str(self.target / "Contents/MacOS/Agent Loft")
        self.crashpad = str(self.target / install_app.CRASHPAD)
        self.helper = str(self.target / "Contents/Frameworks/Agent Loft Helper.app/Contents/MacOS/Agent Loft Helper")
        self.clock = [0.0]

    def patch(self, fake):
        def sleep(seconds):
            self.clock[0] += seconds
        for target, value in (("run", fake.run), ("log", lambda message: None)):
            patcher = mock.patch.object(install_app, target, value)
            patcher.start()
            self.addCleanup(patcher.stop)
        for patcher in (mock.patch.object(install_app.os, "kill", fake.kill),
                        mock.patch.object(install_app.time, "sleep", sleep),
                        mock.patch.object(install_app.time, "monotonic", lambda: self.clock[0])):
            patcher.start()
            self.addCleanup(patcher.stop)

    def replace(self):
        staged = self.root / "staged/Agent Loft.app"
        staged.mkdir(parents=True)
        old, new = ["1.0", "a", None], ["2.0", "b", None]
        with mock.patch.object(install_app, "inspect_app",
                               lambda app, bundle_id, verify=True: new if app == staged else old):
            install_app.replace_app(self.target, self.root / "Trash", staged, old, new, 5, "id")
        return staged

    def test_orphan_crashpad_is_killed_and_quit_finishes(self):
        fake = FakeMac(self.target, {10: self.main, 20: self.crashpad}, exits_on_quit={10}, ignores_term={20})
        self.patch(fake)
        install_app.quit_app(self.target, 5)
        self.assertEqual(fake.signals, [(20, signal.SIGTERM), (20, signal.SIGKILL)])
        self.assertEqual(fake.alive, {})

    def test_other_process_still_times_out_without_replacing_and_reopens(self):
        fake = FakeMac(self.target, {10: self.main, 20: self.crashpad, 30: self.helper}, exits_on_quit={10})
        self.patch(fake)
        with self.assertRaisesRegex(RuntimeError, "退出超时"):
            self.replace()
        self.assertEqual(fake.signals, [])
        self.assertTrue((self.target / "Contents/Info.plist").exists())
        self.assertFalse((self.root / "Trash/Agent Loft 1.0.app").exists())
        self.assertEqual(fake.opened, [self.target])

    def test_failed_reopen_keeps_original_error(self):
        fake = FakeMac(self.target, {10: self.main, 30: self.helper}, exits_on_quit={10})
        fake.open_error = "boom"
        self.patch(fake)
        with self.assertRaisesRegex(RuntimeError, "退出超时"):
            self.replace()
        self.assertEqual(fake.opened, [self.target])

    def test_failure_after_swap_restores_and_reopens_original(self):
        fake = FakeMac(self.target, {10: self.main}, exits_on_quit={10})
        self.patch(fake)
        with self.assertRaisesRegex(ValueError, "安装后签名不匹配"):
            self.replace()
        self.assertTrue((self.target / "Contents/Info.plist").exists())
        self.assertTrue((self.root / "staged/Agent Loft.app").exists())
        self.assertEqual(fake.opened, [self.target])

    def test_running_original_is_not_reopened(self):
        fake = FakeMac(self.target, {10: self.main})
        self.patch(fake)
        with self.assertRaisesRegex(RuntimeError, "退出超时"):
            self.replace()
        self.assertEqual(fake.opened, [])


if __name__ == "__main__":
    unittest.main()
