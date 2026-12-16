"""Portable launch, Windows paths and native picker checks without a desktop."""
import ctypes
import os
from pathlib import Path, PureWindowsPath
import sys
from tempfile import TemporaryDirectory
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import desk
import launch
import server


class PortableTests(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.home = Path(tmp.name).resolve()
        self.workspace = self.home / "示例 工作区"

    def test_workspace_is_separate_and_mistyped_overrides_are_not_created(self):
        with patch.object(desk, "WORKSPACE", self.workspace), patch.dict(os.environ, {"RELAY_WORKSPACE": ""}):
            desk.prepare_workspace()
            self.assertTrue(self.workspace.is_dir())
            desk.prepare_workspace()
            self.workspace.rmdir()
            os.environ["RELAY_WORKSPACE"] = str(self.workspace)
            with self.assertRaises(ValueError):
                desk.prepare_workspace()
            self.assertFalse(self.workspace.exists())

    def test_windows_paths_and_native_binaries(self):
        env = {"PATH": str(self.home), "APPDATA": str(self.home)}
        with (
            patch.dict(os.environ, env, clear=True),
            patch.object(desk, "WINDOWS", True),
            patch.object(desk, "HOME", self.home),
            patch.object(desk, "LOCAL", self.home),
        ):
            for key in desk.NAMES:
                self.assertEqual(desk.probe(key)["auth"], "missing")
            for key, path in (
                ("agy", "agy/bin/agy.exe"), ("claude", ".local/bin/claude.exe"), ("codex", "codex.exe")
            ):
                target = self.home / path
                target.parent.mkdir(parents=True, exist_ok=True)
                target.touch(mode=0o700)
                self.assertEqual(desk.discover(key), str(target))
            script = self.home / "codex.cmd"
            script.touch(mode=0o700)
            os.environ["RELAY_CODEX_BIN"] = str(script)
            self.assertEqual(desk.discover("codex"), "")

    def test_windows_different_drives_and_case(self):
        test_desk = SimpleNamespace(jobs={"1": dict(status="running", mode="edit", id="1", cwd=r"C:\Example")})
        with patch.object(desk, "Path", PureWindowsPath):
            desk.Desk.check_busy(test_desk, r"D:\Example", "edit")
            with self.assertRaises(ValueError):
                desk.Desk.check_busy(test_desk, r"c:\EXAMPLE\sub", "plan")

    def test_windows_port_probe_and_slow_start(self):
        with (
            patch.object(launch.sys, "platform", "win32"),
            patch.object(launch, "HTTPConnection") as http,
            patch.object(launch.socket, "socket") as sock,
        ):
            self.assertFalse(launch.ready(47831))
            http.assert_not_called()
            sock.return_value.__enter__.return_value.bind.side_effect = OSError("busy")
            http.return_value.request.side_effect = launch.socket.timeout()
            with self.assertRaises(SystemExit):
                launch.ready(47831)
            self.assertFalse(launch.ready(47831, starting=True))
            http.return_value.request.side_effect = None
            response = http.return_value.getresponse.return_value
            response.status = 200
            response.read.return_value = b'{"name":"RelayDesk"}'
            self.assertTrue(launch.ready(47831))
            response.read.return_value = b'{"name":"unrelated"}'
            with self.assertRaises(SystemExit):
                launch.ready(47831)

    def test_embedded_launcher_detaches_without_shell(self):
        with (
            patch.object(launch.sys, "platform", "win32"),
            patch.object(launch.subprocess, "CREATE_NO_WINDOW", 0x08000000, create=True),
            patch.object(launch.subprocess, "CREATE_NEW_PROCESS_GROUP", 0x200, create=True),
            patch.object(launch.subprocess, "Popen") as popen,
            patch.object(launch.os, "startfile", create=True) as browser,
        ):
            launch.spawn()
            args, kwargs = popen.call_args
            self.assertEqual(args[0], [sys.executable, "-B", str(launch.base / "server.py")])
            self.assertEqual(kwargs["creationflags"], 0x08000200)
            self.assertFalse(kwargs.get("shell"))
            launch.open_window("http://127.0.0.1:47831/")
            browser.assert_called_once_with("http://127.0.0.1:47831/")

    def test_windows_picker_releases_shell_resources(self):
        shell, ole = Mock(), Mock()
        ole.CoInitialize.return_value = 0
        shell.SHBrowseForFolderW.return_value = 123

        def path_from_id(_, buffer, size, flags):
            buffer.value = r"C:\文档\我的 项目"
            return 1

        shell.SHGetPathFromIDListEx.side_effect = path_from_id
        with patch.object(ctypes, "WinDLL", create=True, side_effect=[shell, ole]):
            self.assertEqual(server.windows_folder(), r"C:\文档\我的 项目")
        ole.CoTaskMemFree.assert_called_once_with(123)
        ole.CoUninitialize.assert_called_once_with()


if __name__ == "__main__":
    unittest.main()
