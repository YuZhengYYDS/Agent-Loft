import tempfile
import unittest
from pathlib import Path

import pinned_helpers


class PinnedHelperTest(unittest.TestCase):
    def test_no_implicit_source(self):
        with self.assertRaises(ValueError):
            pinned_helpers.install(None, None)

    def test_rejects_substitution(self):
        with tempfile.TemporaryDirectory() as folder:
            resources = Path(folder)
            helper = resources / "Agent Loft Menu Bar.app"
            helper.mkdir()
            (helper / "extra").write_bytes(b"altered")
            with self.assertRaisesRegex(ValueError, "Unexpected helper tree"):
                pinned_helpers.verify(resources)

    def test_rejects_redirects(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder)
            (path / "redirect").symlink_to("nonexistent")
            with self.assertRaisesRegex(ValueError, "Unexpected link"):
                pinned_helpers.manifest(path)
