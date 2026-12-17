"""Offline checks for the disposable macOS stage, with no runtime or Node dependency."""
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from mobile_web import prepare_mobile_web


class MobileWebExclusionTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.stage = self.root / "loft-mac-test"
        self.resources = self.stage / "Agent Loft.app/Contents/Resources"
        self.out = self.resources / "app.asar.unpacked/out"
        self.page = self.out / "mobile-web"
        self.core = self.root / "absent-core"

    def test_only_removes_phone_tree_without_a_manifest(self):
        (self.page / "assets").mkdir(parents=True)
        (self.page / "assets/client.js.br").write_bytes(b"payload")
        (self.page / "index.html").touch()
        desktop = self.out / "renderer/assets/MobilePage.js"
        desktop.parent.mkdir(parents=True)
        desktop.write_bytes(b"desktop")
        for _ in range(2):
            prepare_mobile_web(self.resources, self.core)
            self.assertFalse(self.page.exists())
            self.assertEqual(desktop.read_bytes(), b"desktop")
            self.assertFalse(self.core.exists())

    def test_rejects_original_and_non_staged_apps(self):
        for bundle in ["loft-mac-test/Orca.app", "signed/Agent Loft.app"]:
            resources = self.root / bundle / "Contents/Resources"
            target = resources / "app.asar.unpacked/out/mobile-web"
            target.mkdir(parents=True)
            with self.assertRaises(ValueError):
                prepare_mobile_web(resources, self.core)
            self.assertTrue(target.is_dir())

    def test_rejects_links_at_every_level(self):
        # Move each component outside the stage, then point a symlink at it.
        marker = self.page / "assets/old.js"
        marker.parent.mkdir(parents=True)
        marker.write_bytes(b"keep")
        outside = self.root / "outside"
        for component in [marker, *marker.parents]:
            with self.subTest(component=component):
                component.rename(outside)
                component.symlink_to(outside)
                with self.assertRaises((ValueError, OSError)):
                    prepare_mobile_web(self.resources, self.core)
                self.assertTrue(component.is_symlink())
                self.assertEqual(marker.read_bytes(), b"keep")
                component.unlink()
                outside.rename(component)
            if component == self.stage:
                break


if __name__ == "__main__":
    unittest.main()
