"""Tests for build_native_helpers and the bundle.py helper swap.

Run: python3 -B -m unittest discover -s packaging/tools -p 'test_*.py'
"""
import plistlib
import shutil
import subprocess as sp
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(HERE.parent))
import build_native_helpers as b  # noqa: E402

ON_MAC = sys.platform == "darwin" and shutil.which("codesign") and shutil.which("swiftc")


def write(path, text):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text)
    return path


def fake_core(root, *, patched=True):
    ids = b.APP_IDS if patched else ("com.stablyai.orca", "com.stablyai.orca.dev")
    write(root / "native/computer-use-macos/Sources/OrcaComputerUseMacOSCore/TrustedOrcaApplication.swift",
          "\n".join(f'"{i}"' for i in ids))
    product = b.COMPUTER_USE["executable"] if patched else "orca-computer-use-macos"
    write(root / "native/computer-use-macos/Package.swift", f'.macOS("13.4") name: "{product}"')
    write(root / "native/menu-bar-macos/main.swift", "let x = 1\n")
    return root


def fake_app(folder, helper, *, version=b.PRODUCT_VERSION, sign=True):
    """A tiny helper-shaped bundle around a copy of /usr/bin/true, signed ad hoc."""
    app = folder / helper["app"]
    (app / "Contents/MacOS").mkdir(parents=True)
    executable = app / "Contents/MacOS" / helper["executable"]
    shutil.copyfile("/usr/bin/true", executable)
    executable.chmod(0o755)
    (app / "Contents/Info.plist").write_bytes(plistlib.dumps({
        "CFBundleExecutable": helper["executable"], "CFBundleIdentifier": helper["bundle_id"],
        "CFBundleName": helper["name"], "CFBundleShortVersionString": version,
        "CFBundlePackageType": "APPL"}))
    if sign:
        sp.run(["codesign", "--force", "--sign", "-", "--identifier", helper["bundle_id"], app],
               check=True, capture_output=True)
    return app


class CheckPatchedTest(unittest.TestCase):
    def test_accepts_patched_sources(self):
        with tempfile.TemporaryDirectory() as d:
            b.check_patched(fake_core(Path(d)))

    def test_rejects_upstream_allowlist(self):
        with tempfile.TemporaryDirectory() as d:
            with self.assertRaises(SystemExit) as raised:
                b.check_patched(fake_core(Path(d), patched=False))
            self.assertIn("70-native-helpers.patch", str(raised.exception))

    def test_rejects_missing_sources(self):
        with tempfile.TemporaryDirectory() as d:
            with self.assertRaises(SystemExit):
                b.check_patched(Path(d))


class ScanBrandTest(unittest.TestCase):
    def make(self, d, plist_name="Agent Loft Menu Bar", binary=b"\x00plain\x00", name=None):
        app = Path(d) / (name or b.MENU_BAR["app"])
        write(app / "Contents/MacOS/agent-loft-menu-bar", "")
        (app / "Contents/MacOS/agent-loft-menu-bar").write_bytes(binary)
        (app / "Contents/Info.plist").write_bytes(plistlib.dumps({"CFBundleName": plist_name}))
        return app

    def test_clean_helper_passes(self):
        with tempfile.TemporaryDirectory() as d:
            self.assertEqual(b.scan_brand(self.make(d)), [])

    def test_flags_plist_binary_and_file_names(self):
        cases = [
            {"plist_name": "Orca Menu Bar"},
            {"binary": b"\x00launched by Orca in app mode\x00"},
            {"binary": b"\x00com.stablyai.orca.dev\x00"},
            {"binary": b"\x00subject.OU 6CX3WHS9HZ\x00"},
            {"name": "Orca Menu Bar.app"},
        ]
        for case in cases:
            with self.subTest(case=case), tempfile.TemporaryDirectory() as d:
                self.assertTrue(b.scan_brand(self.make(d, **case)))

    def test_internal_module_names_are_not_brand_words(self):
        # Swift metadata keeps the module name; "OrcaComputerUseMacOSCore" is not a visible word.
        with tempfile.TemporaryDirectory() as d:
            app = self.make(d, binary=b"\x0024OrcaComputerUseMacOSCore\x00")
            self.assertEqual(b.scan_brand(app), [])


@unittest.skipUnless(ON_MAC, "needs macOS codesign and swiftc")
class BundleHookTest(unittest.TestCase):
    def setUp(self):
        import bundle
        self.bundle = bundle
        self.tmp = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.tmp)
        self.resources = self.tmp / "Resources"
        for name in bundle.UPSTREAM_HELPERS:
            (self.resources / name / "Contents").mkdir(parents=True)
        self.built = self.tmp / "built"
        self.built.mkdir()

    def swap(self, trial=False):
        with mock.patch.object(b, "build_helpers", side_effect=lambda folder: shutil.copytree(self.built, folder)):
            self.bundle.replace_native_helpers(self.resources, self.tmp, trial)

    def test_failed_copy_does_not_publish_partial_helpers(self):
        core = fake_core(self.tmp / "source")
        write(core / ".loft-source", "release")
        output = self.tmp / "out"

        def binary(_core, _scratch, _universal, destination):
            destination.parent.mkdir(exist_ok=True)
            destination.write_bytes(b"test helper")

        def fail_copy(tool, stage, ready):
            self.assertEqual(tool, "ditto")
            shutil.copytree(stage, ready)
            raise OSError("copy interrupted")

        before = set(self.tmp.iterdir())
        smoke = sp.CompletedProcess([], 13, stderr="Agent Loft Computer Use provider")
        with mock.patch.object(b, "build_computer_use_binary", binary), \
                mock.patch.object(b, "build_menu_bar_binary", binary), \
                mock.patch.object(b, "run", fail_copy), mock.patch.object(b, "sign", return_value="fake"), \
                mock.patch.object(sp, "check_output", return_value="arm64"), \
                mock.patch.object(sp, "run", return_value=smoke), self.assertRaisesRegex(OSError, "copy interrupted"):
            b.build_helpers(output, core=core)
        self.assertEqual(set(self.tmp.iterdir()), before)

    def test_trial_rejects_production_registration(self):
        for helper in b.registered_helpers(False):
            fake_app(self.built, helper)
        with self.assertRaises(ValueError):
            self.swap(trial=True)

    def test_trial_uses_distinct_registration(self):
        for helper in b.registered_helpers(True):
            self.assertTrue(helper["bundle_id"].startswith(b.APP_IDS[1] + "."))
            fake_app(self.built, helper)
        self.swap(trial=True)

    def test_swaps_upstream_helpers_for_the_built_ones(self):
        for helper in (b.MENU_BAR, b.COMPUTER_USE):
            fake_app(self.built, helper)
        self.swap()
        self.assertEqual(sorted(p.name for p in self.resources.iterdir()),
                         sorted([b.MENU_BAR["app"], b.COMPUTER_USE["app"]]))
        for helper in (b.MENU_BAR, b.COMPUTER_USE):
            sp.run(["codesign", "--verify", "--deep", "--strict", self.resources / helper["app"]], check=True)

    def test_rejects_a_helper_from_another_version(self):
        fake_app(self.built, b.MENU_BAR, version="0.0.1")
        fake_app(self.built, b.COMPUTER_USE)
        with self.assertRaises(ValueError):
            self.swap()

    def test_rejects_an_unsigned_helper(self):
        fake_app(self.built, b.MENU_BAR, sign=False)
        fake_app(self.built, b.COMPUTER_USE)
        with self.assertRaises(sp.CalledProcessError):
            self.swap()

    def test_requires_the_upstream_layout(self):
        shutil.rmtree(self.resources / self.bundle.UPSTREAM_HELPERS[0])
        for helper in (b.MENU_BAR, b.COMPUTER_USE):
            fake_app(self.built, helper)
        with self.assertRaises(FileNotFoundError):
            self.swap()


@unittest.skipUnless(ON_MAC, "needs swiftc")
class XCTestShimTest(unittest.TestCase):
    def run_tests(self, body):
        with tempfile.TemporaryDirectory() as d:
            core = Path(d) / "core"
            package = core / "native/computer-use-macos"
            write(package / "Sources/OrcaComputerUseMacOSCore/Value.swift",
                  "public func answer() -> Int { 42 }\n")
            write(package / "Tests/OrcaComputerUseMacOSTests/ValueTests.swift",
                  "@testable import OrcaComputerUseMacOSCore\nimport XCTest\n\n"
                  "final class ValueTests: XCTestCase {\n    func testAnswer() throws {\n"
                  f"        {body}\n    }}\n}}\n")
            scratch = Path(d) / "scratch"
            scratch.mkdir()
            with mock.patch.object(b, "xctest_available", return_value=False):
                b.run_swift_tests(core, scratch)

    def test_passing_test_passes(self):
        self.run_tests("XCTAssertEqual(answer(), 42); XCTAssertNil(Optional<Int>.none)")

    def test_failing_assertion_fails_the_run(self):
        with self.assertRaises(sp.CalledProcessError):
            self.run_tests("XCTAssertEqual(answer(), 41)")

    def test_thrown_error_fails_the_run(self):
        with self.assertRaises(sp.CalledProcessError):
            self.run_tests("_ = try XCTUnwrap(Optional<Int>.none)")


if __name__ == "__main__":
    unittest.main()
