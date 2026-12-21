"""Offline resource checks. Set LOFT_TEST_RESOURCES to test a copied Mac runtime."""
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import loft_resources  # noqa: E402


CORE = Path(__file__).resolve().parents[2] / ".loft-core"
RUNTIME = os.environ.get("LOFT_TEST_RESOURCES")


class PluginResourcesTest(unittest.TestCase):
    def setUp(self):
        scratch = tempfile.TemporaryDirectory()
        self.addCleanup(scratch.cleanup)
        root = Path(scratch.name)
        self.core = root / "core"
        self.resources = root / "stage"
        self.index = self.resources / "plugins/launch/orca-marketplace.json"
        self.index.parent.mkdir(parents=True)
        self.index.write_text('{"plugins":[{"source":{"kind":"git"}}]}')
        self.local = self.index.with_name("bundled-plugins.json")
        self.local.write_bytes(b'{"version":1,"plugins":[]}')
        shutil.copytree(self.resources, self.core / "resources")
        (self.core / "resources/plugins/launch/orca-marketplace.json").rename(
            self.core / "resources/plugins/launch/loft-marketplace.json"
        )
        self.hook = self.resources / "relay/wsl/wsl-agent-hook-relay.js"
        self.hook.parent.mkdir(parents=True)
        self.hook.write_text('var x={owner:"stablyai/orca/claude-agent-view"},y="orca-agent-view.json"')

    def test_publish_renames_engines_and_marks_origin(self):
        plugin = self.resources / "example"
        plugin.mkdir()
        path = plugin / "orca-plugin.json"
        original = {"id": "orca-theme", "name": "Themes for Orca", "engines": {"orca": ">=1.4.0"}}
        path.write_text(json.dumps(original))
        (plugin / "README.md").write_text("# Themes for Orca\n")
        loft_resources._publish_plugin(plugin, "yuzhengyyds.agent-loft-theme")
        self.assertFalse(path.exists())
        release = json.loads((plugin / "agent-loft-plugin.json").read_text())
        self.assertEqual(release["name"], "Themes for Agent Loft")
        self.assertEqual(release["engines"], {"agent-loft": ">=1.4.0"})
        self.assertEqual(release["license"], "MIT")
        self.assertIn("Lovecast Inc.", (plugin / "ORCA-LICENSE").read_text())
        self.assertIn("stablyai", (plugin / "README.md").read_text())

    def test_refuses_unexpected_marketplace(self):
        self.index.write_text('{"different":true}')
        with self.assertRaisesRegex(ValueError, "marketplace"):
            loft_resources.prepare_loft_resources(self.resources, self.core)
        self.assertEqual(self.index.read_text(), '{"different":true}')

    def test_other_wsl_references_are_not_ownership(self):
        self.hook.write_text(self.hook.read_text() + ',"https://github.com/stablyai/orca"')
        with self.assertRaisesRegex(ValueError, "ownership"):
            loft_resources.prepare_loft_resources(self.resources, self.core)
        self.assertIn('"git"', self.index.read_text())


@unittest.skipUnless(RUNTIME, "requires LOFT_TEST_RESOURCES and a prepared .loft-core")
class PackagedPluginTest(unittest.TestCase):
    def test_pinned_plugins_and_hook(self):
        original = Path(RUNTIME)
        with tempfile.TemporaryDirectory() as folder:
            stage = Path(folder)
            sdk = [part for part, _ in loft_resources._PLUGIN_SDK]
            for part in ("plugins/launch", "relay/wsl", *sdk):
                shutil.copytree(original / part, stage / part)
            loft_resources.prepare_loft_resources(stage, CORE)
            hook = Path("relay/wsl/wsl-agent-hook-relay.js")
            self.assertEqual((stage / hook).read_bytes(), (original / hook).read_bytes())
            launch = Path("plugins/launch")
            pins = json.loads((CORE / "src/main/plugins/bootstrap/loft-bundles.json").read_bytes())
            self.assertEqual(len(pins), 3)
            for pin in pins:
                before = original / launch / pin["legacyKey"]
                after = stage / launch / pin["pluginKey"]
                self.assertFalse((stage / launch / pin["legacyKey"]).exists())
                self.assertTrue((before / "orca-plugin.json").is_file())
                self.assertFalse((before / "agent-loft-plugin.json").exists())
                fixed = loft_resources._FIXED_RECIPES.get(pin["legacyKey"], ())
                for path in before.rglob("*"):
                    relative = path.relative_to(before)
                    if relative.as_posix() in fixed:
                        source = CORE / "resources/plugins/launch" / pin["legacyKey"] / relative
                        self.assertEqual((after / relative).read_bytes(), source.read_bytes())
                    elif path.is_file() and path.name not in ("README.md", "orca-plugin.json"):
                        self.assertEqual(path.read_bytes(), (after / relative).read_bytes())
                self.assertFalse((after / "orca-plugin.json").exists())
                meta = json.loads((after / "agent-loft-plugin.json").read_bytes())
                self.assertEqual(meta["publisher"], "yuzhengyyds")
                self.assertEqual(meta["repository"], "https://github.com/YuZhengYYDS/Agent-Loft")
                self.assertEqual(meta["author"]["name"], "Agent Loft contributors")
                self.assertEqual(meta["license"], "MIT")
                self.assertIn("Agent Loft", meta["name"])
                self.assertEqual(list(meta["engines"]), ["agent-loft"])
                self.assertNotIn("signature", meta)
                self.assertIn("Lovecast Inc.", (after / "ORCA-LICENSE").read_text())
            for path in (stage / launch).rglob("*"):
                if path.is_file():
                    self.assertNotRegex(path.read_bytes(), rb"github\.com/stablyai|Themes for Orca")
            for part, suffix in loft_resources._PLUGIN_SDK:
                names = sorted(p.name for p in (stage / part).iterdir())
                self.assertTrue(names and all(n.startswith("agent-loft") and n.endswith(suffix) for n in names))
                source = CORE / "resources" / part.removeprefix("app.asar.unpacked/resources/")
                for name in names:
                    self.assertEqual((stage / part / name).read_bytes(), (source / name).read_bytes())
            subprocess.run([
                "node", "--import", "tsx", "-e",
                Path(__file__).with_name("loft_plugin_upgrade.cjs").read_text(), stage, original.resolve(),
            ], cwd=CORE, check=True, env={"HOME": folder, "TMPDIR": folder, "PATH": os.environ["PATH"]})


if __name__ == "__main__":
    unittest.main()
