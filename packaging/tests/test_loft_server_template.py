"""Offline tests for the staged template and real slot materializer."""
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import loft_resources as loft  # noqa: E402


ROOT = Path(__file__).resolve().parents[2]
CORE = ROOT / ".loft-core"
RUNTIME = os.environ.get("LOFT_TEST_RESOURCES")
PAGE = "out/mobile-web/"
MANIFEST = PAGE + "manifest.json"


class DesktopInventoryTest(unittest.TestCase):
    def test_exclude_page_references_only(self):
        with tempfile.TemporaryDirectory() as folder:
            resources = Path(folder)
            old = {"native": "unchanged", MANIFEST: "old", PAGE + "old.js.br": "old"}
            manifest = {"commonSha256": old.copy(), "packagedCommonPaths": old.copy()}
            loft._desktop_inventory(manifest, resources)
            for mapping in manifest.values():
                self.assertEqual(mapping, {"native": "unchanged"})
            manifest["packagedCommonPaths"]["native"] = "app.asar.unpacked/" + MANIFEST
            with self.assertRaisesRegex(ValueError, "mobile reference"):
                loft._desktop_inventory(manifest, resources)

    def test_orphan_page_rejected(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            (root / "loftd-template" / PAGE).mkdir(parents=True)
            with self.assertRaisesRegex(ValueError, "mobile resources"):
                loft._desktop_inventory({}, root)


@unittest.skipUnless(RUNTIME, "requires LOFT_TEST_RESOURCES and a prepared .loft-core")
class TemplateTest(unittest.TestCase):
    def test_offline_desktop_slots_and_serve(self):
        source = Path(RUNTIME).resolve()
        with tempfile.TemporaryDirectory() as folder:
            stage = Path(folder) / "Resources"

            def run_node(*args):
                return subprocess.check_output(
                    ["node", *args], cwd=CORE, text=True,
                    env={"PATH": os.environ["PATH"], "HOME": folder, "TMPDIR": folder},
                )

            index = "loftd-template/loftd-template.json"

            def pinned(name):
                return name.replace("loftd-template", "orcad-template")

            paths = run_node("-e", """
                const {listLoftdTemplateResourcePaths} =
                  require('./config/scripts/loftd-distribution/template/verify-packaged-loftd-template.cjs')
                console.log(JSON.stringify(listLoftdTemplateResourcePaths(require(process.argv[1]))))
            """, source / pinned(index))
            for name in json.loads(paths):
                (stage / pinned(name)).parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(source / pinned(name), stage / pinned(name))
            with self.assertRaisesRegex(ValueError, "mobile resources"):
                loft.prepare_loft_server_template(stage, CORE)
            mobile = stage / "app.asar.unpacked" / PAGE
            shutil.rmtree(mobile)
            loft.prepare_loft_server_template(stage, CORE)
            original = json.loads((source / pinned(index)).read_bytes())
            updated = json.loads((stage / index).read_bytes())
            self.assertNotIn("mobile-web", json.dumps(updated))
            # 1.8.0 slot names, same native files.
            for target, entry in original["targets"].items():
                files = updated["targets"][target]["files"]
                self.assertEqual(sorted(files.values()), sorted(entry["files"].values()))
                self.assertTrue(set(files) & {"bin/agent-loft-provider-exec", "bin/agent-loft.exe"})
            self.assertIn("bin/agent-loft-terminal-host", updated["targets"]["linux-x64-glibc"]["files"])
            self.assertNotEqual(updated["commonSha256"]["loftd-server.js"],
                                original["commonSha256"]["orcad-server.js"])
            self.assertTrue((stage / "loftd-template/loftd.js").is_file())
            self.assertNotRegex(json.dumps(updated), r'"(?:orcad(?:-server)?\.js|bin/orca[-.][\w-]+)"')
            for script in (stage / "loftd-template").rglob("*.js"):
                self.assertNotRegex(script.read_bytes(), rb"(?i)(?:onorca|orca)\.dev\b|github\.com/stablyai")
            run_node("--import", "tsx", "-e",
                     Path(__file__).with_name("loft_server_slots.cjs").read_text(), stage, folder)


if __name__ == "__main__":
    unittest.main()
