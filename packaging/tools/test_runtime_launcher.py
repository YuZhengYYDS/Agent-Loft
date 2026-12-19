"""Exercise the actual shell launcher with a disposable stand-in, never Electron."""
from pathlib import Path
import plistlib
import shutil
import subprocess
import sys
import tempfile
import unittest


@unittest.skipUnless(sys.platform == "darwin", "macOS plutil")
class LauncherTest(unittest.TestCase):
    def test_profile_and_single_credential(self):
        with tempfile.TemporaryDirectory() as temp:
            home = Path(temp).resolve()
            contents = home / "Test.app/Contents"
            resources = contents / "Resources"
            binary = contents / "MacOS/Fixture"
            binary.parent.mkdir(parents=True)
            binary.write_text("""#!/bin/bash
set -eu
[[ ${ORCA_PAIRING_CODE-} == fixture && ! ${AGENT_LOFT_PAIRING_CODE+x} ]] || exit 70
[[ $ORCA_USER_DATA_PATH == "$AGENT_LOFT_USER_DATA_PATH" ]] || exit 71
[[ $2 == --version ]] || exit 72
printf '%s' "$AGENT_LOFT_USER_DATA_PATH"
""")
            binary.chmod(0o700)
            (contents / "Info.plist").write_bytes(plistlib.dumps({"CFBundleExecutable": "Fixture"}))
            entry = resources / "app.asar.unpacked/out/cli/index.js"
            entry.parent.mkdir(parents=True)
            entry.touch()
            main = resources / "bin/agent-loft"
            main.parent.mkdir()
            shutil.copyfile(Path(__file__).resolve().parents[1] / "macos-cli", main)
            main.chmod(0o700)
            legacy = main.with_name("orca")
            legacy.symlink_to(main.name)
            for command in [legacy, main]:
                for preferred in [None, "", str(home / "new path")]:
                    with self.subTest(command=command.name, preferred=preferred):
                        env = dict(HOME=str(home), PATH="/usr/bin:/bin",
                                   ORCA_USER_DATA_PATH=str(home / "custom"),
                                   ORCA_PAIRING_CODE="fixture")
                        if preferred is not None:
                            env.update(AGENT_LOFT_USER_DATA_PATH=preferred,
                                       AGENT_LOFT_PAIRING_CODE="fixture", ORCA_PAIRING_CODE="stale")
                        result = subprocess.check_output([command, "--version"], env=env, text=True)
                        self.assertEqual(result, preferred if preferred is not None else env["ORCA_USER_DATA_PATH"])


if __name__ == "__main__":
    unittest.main()
