"""The macOS bundle renames the runtime's native helpers to the names the app looks up."""

import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import bundle  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]


class NativeRenameTest(unittest.TestCase):
    def contents(self, folder, extra=()):
        contents = Path(folder) / "Contents"
        for old, _ in bundle.NATIVE_RENAMES:
            (contents / old).parent.mkdir(parents=True, exist_ok=True)
            (contents / old).write_text(old)
        (contents / "Resources/orca-local-build.json").write_text("{}")
        (contents / "Resources/bin/orca").write_text("removed later by bundle()")
        for name in extra:
            (contents / name).write_text(name)
        return contents

    def test_renames_every_helper_and_leaves_no_orca_executable(self):
        with tempfile.TemporaryDirectory() as folder:
            contents = self.contents(folder)
            bundle.rename_native_helpers(contents)
            for old, new in bundle.NATIVE_RENAMES:
                self.assertFalse((contents / old).exists(), old)
                self.assertEqual((contents / new).read_text(), old)
            self.assertEqual(sorted(p.name for p in (contents / "MacOS").iterdir()), [
                "agent-loft-keyboard-layout", "agent-loft-notification-status",
                "agent-loft-process-footprint", "agent-loft-provider-exec", "agent-loft-socket-owner"])

    def test_refuses_a_helper_it_does_not_know(self):
        with tempfile.TemporaryDirectory() as folder:
            contents = self.contents(folder, ["MacOS/orca-new-helper"])
            with self.assertRaisesRegex(ValueError, "orca-new-helper"):
                bundle.rename_native_helpers(contents)

    def test_the_app_looks_up_every_new_name(self):
        sources = subprocess.check_output(["git", "grep", "--untracked", "-h", "-e", "agent-loft-", "-e", "agent_loft_", "-e", "packagedBinaryName(",
                                           "--", "src/main", "src/shared"], cwd=ROOT, text=True)
        for _, new in bundle.NATIVE_RENAMES:
            name = Path(new).name
            base = name.removeprefix("agent-loft-")
            # Resolvers build some names as packagedBinaryName('<base>').
            self.assertTrue(name in sources or f"packagedBinaryName('{base}'" in sources, name)


if __name__ == "__main__":
    unittest.main()
