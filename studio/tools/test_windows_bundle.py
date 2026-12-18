"""Offline checks for the Windows package boundary, also runnable on macOS."""
import struct
import sys
import tempfile
import unittest
from pathlib import Path
from zipfile import ZipFile

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from windows_bundle import archive_app, require_x64
from bundle import verify_desktop_payload


class WindowsPackageTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.app = self.root / "自定义 build"
        self.app.mkdir()

    def test_requires_amd64_pe(self):
        module = self.app / "addon.node"
        header = b"MZ" + bytes(58) + struct.pack("<I", 64) + b"PE\0\0"
        module.write_bytes(header + b"\x64\x86")
        require_x64(module)
        for invalid in (header + b"\x64\xaa", header + b"\x4c\x01", b"MZ", b"not a PE"):
            module.write_bytes(invalid)
            with self.assertRaises(ValueError):
                require_x64(module)

    def test_zip_has_one_portable_root_and_preserves_unpacked_assets(self):
        (self.app / "Agent Loft.exe").write_bytes(b"exe")
        file = self.app / "resources/app.asar.unpacked/out/renderer/index.html"
        file.parent.mkdir(parents=True)
        file.write_bytes(b"ui")
        zip_path = self.root / "dist/portable.zip"
        archive_app(self.app, zip_path)
        with ZipFile(zip_path) as archive:
            self.assertIsNone(archive.testzip())
            self.assertEqual(archive.read("Agent Loft/Agent Loft.exe"), b"exe")
            self.assertEqual(archive.read("Agent Loft/resources/app.asar.unpacked/out/renderer/index.html"), b"ui")
            self.assertEqual(len(archive.namelist()), 2)

    def test_no_mobile_runtime(self):
        page = self.app / "resources/app.asar.unpacked/out/mobile-web"
        page.mkdir(parents=True)
        with self.assertRaisesRegex(ValueError, "mobile-web"):
            verify_desktop_payload(self.app)


if __name__ == "__main__":
    unittest.main()
