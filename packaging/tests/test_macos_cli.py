"""Run the packaged macOS launcher in a fresh shell, without a desktop session."""

import json
import os
import plistlib
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import bundle  # noqa: E402

STUDIO = Path(__file__).resolve().parents[1]
VERSION = json.loads((STUDIO / "product.json").read_text())["version"]


def program(path, body):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("#!/bin/sh\n" + body + "\n")
    path.chmod(0o755)


@unittest.skipUnless(sys.platform == "darwin", "requires macOS plutil and readlink")
class MacLauncherTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory(prefix="launcher test ")
        self.addCleanup(temp.cleanup)
        self.home = Path(temp.name).resolve()
        self.support = self.home / "Library/Application Support"
        self.contents = self.home / "Parent.app/Preview [1]/Agent Loft.app/Contents"
        self.launcher = self.contents / "Resources/bin/agent-loft"
        self.launcher.parent.mkdir(parents=True)
        shutil.copyfile(STUDIO / "macos-cli", self.launcher)
        self.launcher.chmod(0o755)
        self.link = self.home / "bin/orca"
        self.link.parent.mkdir()
        legacy = self.launcher.with_name("orca")
        legacy.symlink_to(self.launcher.name)
        (self.home / "actual").symlink_to(legacy)
        self.link.symlink_to("../actual")
        self.plist = self.contents / "Info.plist"
        self.plist.write_bytes(plistlib.dumps({"CFBundleExecutable": "Agent Loft"}))
        self.main = self.contents / "MacOS/Agent Loft"
        self.root = self.contents / "Resources/app.asar.unpacked"
        self.cli = self.root / "out/cli/index.js"
        self.cli.parent.mkdir(parents=True)
        self.cli.touch()
        (self.root / "out/package.json").write_text(json.dumps({"version": VERSION}))
        program(self.main, r'''printf '%s\0' "$ELECTRON_RUN_AS_NODE" "$@"''')

    def run_cli(self, *args, **env):
        return subprocess.run(
            ["/bin/zsh", "-f", "-c", 'exec orca "$@"', "test", *args],
            env={"HOME": str(self.home), "PATH": f"{self.link.parent}:/usr/bin:/bin",
                 "ORCA_BACKGROUND_LAUNCH": "1", **env},
            cwd=self.home, capture_output=True, text=True, timeout=10, check=False,
        )

    def assert_electron(self, *args, **env):
        result = self.run_cli(*args, **env)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(result.stdout.split("\0"), ["1", str(self.cli), *args, ""])

    def runtime(self, profile, body):
        directory = profile / "runtime/bun-aot" / VERSION
        program(directory / "orca-runtime", body)
        (directory / ".cli-enabled").touch()

    def test_fresh_shell_and_symlinks_with_binary_plist(self):
        self.assert_electron("--version")
        name = "Agent Loft Beta"
        self.main.rename(self.main.with_name(name))
        self.plist.write_bytes(plistlib.dumps({"CFBundleExecutable": name}, fmt=plistlib.FMT_BINARY))
        self.assert_electron("repo", "list", "", "two words", "$HOME", "*", "--json",
                             ORCA_CLI_COMMAND=str(self.launcher))

    def test_no_implicit_legacy_runtime_or_helper(self):
        for name in ("Orca", "orca"):
            self.runtime(self.support / name, "exit 71")
        program(self.contents / "Helpers/Orca Agents.app/Contents/MacOS/Orca Agents", "exit 72")
        self.assert_electron("repo", "list")
        self.assert_electron("--version")

    def test_only_selected_profile_can_supply_aot(self):
        profile = self.home / "explicit profile"
        self.runtime(self.support / "Agent Loft", "echo default")
        self.assertEqual(self.run_cli("status").stdout, "default\n")
        self.assert_electron("status", ORCA_USER_DATA_PATH=str(profile))
        self.runtime(profile, r'''printf '%s\0' "$ORCA_CLI_ELECTRON_EXECUTABLE" "$ORCA_CLI_APP_ROOT" "$@"''')
        for variable in ("ORCA_USER_DATA_PATH", "AGENT_LOFT_USER_DATA_PATH"):
            result = self.run_cli("repo", "list", **{variable: str(profile)})
            self.assertEqual(result.stdout.split("\0"), [
                str(self.main), str(self.root), "--orca-internal-child", "cli", "repo", "list", ""
            ], result.stderr)
        self.assert_electron("profile", "list")
        self.assert_electron("--version", ORCA_DISABLE_BUN_AOT_RUNTIME="1")

    def test_explicit_session_handoff_preserves_arguments_and_exit(self):
        other = self.home / "session cli"
        program(other, 'echo "$ORCA_CLI_HANDOFF|$1|$2"; exit 42')
        result = self.run_cli("repo", "two words", ORCA_CLI_COMMAND=str(other))
        self.assertEqual((result.returncode, result.stdout), (42, f"{other}|repo|two words\n"))

    def test_trial_ignores_a_different_installation(self):
        other = self.home / "previous cli"
        program(other, "exit 72")
        profile = bundle.profile_name(True)
        self.assertEqual(profile, "Agent Loft 1.6.0 Trial")
        (self.contents / "Resources/agent-loft-trial").write_text(profile + "\n")
        program(self.main, 'echo "$ORCA_USER_DATA_PATH"')
        result = self.run_cli("status", ORCA_CLI_COMMAND=str(other), ORCA_USER_DATA_PATH=str(self.home))
        self.assertEqual(result.stdout.strip(), str(self.support / profile), result.stderr)

    def test_reject_invalid_metadata_and_missing_or_external_executables(self):
        program(self.contents / "MacOS/Orca", "exit 0")
        program(self.contents / "outside", "exit 0")
        self.main.unlink()
        for value in (None, "", ".", "..", 42, "../outside", "/bin/sh", "Agent Loft"):
            with self.subTest(value=value):
                data = {} if value is None else {"CFBundleExecutable": value}
                self.plist.write_bytes(plistlib.dumps(data))
                result = self.run_cli("status")
                self.assertNotEqual(result.returncode, 0)
                self.assertIn("Agent Loft CLI", result.stderr)
                self.assertNotIn("Orca.app", result.stderr)
        self.main.symlink_to(self.contents / "outside")
        self.assertNotEqual(self.run_cli("--version").returncode, 0)
        self.plist.unlink()
        self.assertNotEqual(self.run_cli("repo", "list").returncode, 0)

    def test_build_check_rejects_wrong_version_despite_matching_external_cli(self):
        other = self.home / "external"
        program(other, f"echo {VERSION}")
        self.runtime(self.home, f"echo {VERSION}")
        with patch.dict(os.environ, ORCA_CLI_COMMAND=str(other), ORCA_USER_DATA_PATH=str(self.home)):
            program(self.main, f'echo "{VERSION} extra"')
            with self.assertRaises(ValueError):
                bundle.verify_cli(self.launcher, self.home / "bad")
            program(self.main, f'echo "{VERSION}"')
            bundle.verify_cli(self.launcher, self.home / "good")


@unittest.skipUnless(sys.platform == "darwin" and os.environ.get("AGENT_LOFT_TEST_APP"),
                     "set AGENT_LOFT_TEST_APP to a local macOS trial bundle")
class PackagedTrialTest(unittest.TestCase):
    def test_signed_trial_in_fresh_shell(self):
        app = Path(os.environ["AGENT_LOFT_TEST_APP"]).resolve()
        subprocess.run(["/usr/bin/codesign", "--verify", "--strict", "--deep", app], check=True)
        contents = app / "Contents"
        info = plistlib.loads((contents / "Info.plist").read_bytes())
        self.assertEqual(info["CFBundleIdentifier"], bundle.bundle_id(True))
        self.assertEqual(info["CFBundleShortVersionString"], VERSION)
        self.assertEqual(info["CFBundleVersion"], VERSION)
        resources = contents / "Resources"
        helpers = list((contents / "Frameworks").glob("Agent Loft Helper*.app"))
        self.assertEqual(len(helpers), 4)
        for helper in helpers:
            metadata = plistlib.loads((helper / "Contents/Info.plist").read_bytes())
            self.assertTrue(metadata["CFBundleIdentifier"].startswith(bundle.bundle_id(True) + "."))
            self.assertEqual(metadata["CFBundleVersion"], VERSION)
            for key, value in metadata.items():
                if key.endswith("UsageDescription"):
                    self.assertNotIn("Orca", value, f"{helper.name} {key}")
        for name, suffix in (("Computer Use", "computer-use"), ("Menu Bar", "menu-bar")):
            self.assertFalse((resources / f"Orca {name}.app").exists())
            native = resources / f"Agent Loft {name}.app"
            metadata = plistlib.loads((native / "Contents/Info.plist").read_bytes())
            identifier = bundle.bundle_id(True) + "." + suffix
            self.assertEqual(metadata["CFBundleIdentifier"], identifier)
            self.assertEqual(metadata["CFBundleExecutable"], "agent-loft-" + suffix)
            self.assertEqual(metadata["CFBundleShortVersionString"], VERSION)
            self.assertTrue((native / "Contents/MacOS" / metadata["CFBundleExecutable"]).is_file())
            subprocess.run(["codesign", "--verify", "--deep", "--strict", native], check=True)
            signature = subprocess.run(["codesign", "-dvvv", native], check=True, capture_output=True, text=True)
            self.assertRegex(signature.stderr, r"flags=0x[0-9a-f]+\([^)]*\bruntime\b")
            for field in ("Identifier=" + identifier, "Signature=adhoc", "TeamIdentifier=not set"):
                self.assertIn(field, signature.stderr.splitlines())
        self.assertFalse((resources / "app-update.yml").exists())
        self.assertEqual((resources / "agent-loft-trial").read_text().strip(), bundle.profile_name(True))
        self.assertEqual((resources / "bin/agent-loft").read_bytes(), (STUDIO / "macos-cli").read_bytes())
        self.assertTrue((resources / "bin/orca").samefile(resources / "bin/agent-loft"))
        for name in ("orca-local-build.json", "app.asar.unpacked/out/package.json"):
            self.assertEqual(json.loads((resources / name).read_text())["version"], VERSION)

        with tempfile.TemporaryDirectory(prefix="trial home ") as home:
            for old in ("Orca", "orca", "Agent Loft"):
                directory = Path(home) / "Library/Application Support" / old / "runtime/bun-aot" / VERSION
                program(directory / "orca-runtime", "exit 73")
                (directory / ".cli-enabled").touch()
            env = {"HOME": home, "PATH": f"{resources}/bin:/usr/bin:/bin", "ORCA_BACKGROUND_LAUNCH": "1"}

            def invoke(*args):
                return subprocess.check_output(
                    ["/bin/zsh", "-f", "-c", 'exec "$@"', "test", *args],
                    env=env, cwd=home, timeout=30, text=True,
                )

            for command in ("agent-loft", "orca"):
                self.assertEqual(invoke(command, "--version"), VERSION + "\n")
                help_text = invoke(command, "--help")
                self.assertIn("Usage: agent-loft ", help_text)
                self.assertNotRegex(help_text, r"\b[Oo]rca\b")
                commands = json.loads(invoke(command, "agent-context", "--json"))["commands"]
                self.assertTrue(any(c["command"] == "repo list" for c in commands))
                self.assertTrue(all(c["usage"].startswith("agent-loft ") for c in commands))
