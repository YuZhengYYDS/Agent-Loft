"""Offline resource checks. Set LOFT_TEST_RESOURCES to test a copied Mac runtime."""
import json
import os
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

from studio import loft_resources


CORE = Path(__file__).resolve().parents[1] / ".loft-core"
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
        self.hook = self.resources / "relay/wsl/wsl-agent-hook-relay.js"
        self.hook.parent.mkdir(parents=True)
        self.hook.write_text('var x={owner:"stablyai/orca/claude-agent-view"},y="orca-agent-view.json"')

    def test_only_legacy_git_catalog_changes(self):
        before = self.hook.read_bytes()
        loft_resources.prepare_loft_resources(self.resources, self.core)
        self.assertEqual(json.loads(self.index.read_text())["plugins"], [])
        self.assertEqual(self.local.read_bytes(), b'{"version":1,"plugins":[]}')
        self.assertEqual(self.hook.read_bytes(), before)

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
            for part in ("plugins/launch", "relay/wsl"):
                shutil.copytree(original / part, stage / part)
            loft_resources.prepare_loft_resources(stage, CORE)
            for path in stage.rglob("*"):
                if path.is_file() and path.name != "orca-marketplace.json":
                    self.assertEqual(path.read_bytes(), (original / path.relative_to(stage)).read_bytes())
            subprocess.run([
                "node", "--import", "tsx", "-e", """
                const root = process.argv[1]
                const assert = require('node:assert/strict')
                const verify = require('./config/scripts/desktop-distribution/runtime-verification/verify-packaged-plugin-resources.cjs')
                verify.verifyPackagedPluginResources(root)
                const { pluginMarketplaceSchema } = require('./src/shared/plugins/catalog/plugin-marketplace.ts')
                const catalog = pluginMarketplaceSchema.parse(require(root + '/plugins/launch/orca-marketplace.json'))
                assert.deepEqual(catalog.plugins, [])
                const { bootstrapBundledPlugins } = require('./src/main/plugins/bootstrap/plugin-bundled-bootstrap.ts')
                const options = {root: root + '/plugins/launch', userDataPath: root + '/profile', hostVersion: '1.6.0'}
                ;(async () => {
                    const first = await bootstrapBundledPlugins(options)
                    assert.deepEqual(first.errors, [])
                    assert.equal(first.installed.length, 2)
                    const next = await bootstrapBundledPlugins(options)
                    assert.deepEqual(next.unchanged, first.installed)
                    assert.deepEqual(next.errors, [])
                })().catch(error => { console.error(error); process.exitCode = 1 })
                """, stage,
            ], cwd=CORE, check=True, env={"HOME": folder, "PATH": os.environ["PATH"]})


if __name__ == "__main__":
    unittest.main()
