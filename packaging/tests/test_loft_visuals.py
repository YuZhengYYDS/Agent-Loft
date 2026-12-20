"""No app or helper launches. Exercise the two disposable resource trees."""
import json
import sys
from pathlib import Path
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import loft_resources as loft  # noqa: E402


class VisualResourcesTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        # Callers pass resolved roots; macOS temp dirs sit behind /var -> /private/var.
        root = Path(temp.name).resolve()
        self.resources = root / "Contents/Resources"
        self.core = root / "core"
        self.source = self.core / "resources/native-chat-visuals"
        self.template = self.resources / "orcad-template"
        self.files = {
            ".claude-plugin/plugin.json": b'{"name":"agent-loft-native-chat"}',
            "skills/agent-loft-chat-visuals/SKILL.md":
                b'---\nname: agent-loft-chat-visuals\n---\n::agent-loft-visual{file="plot.html"}\n',
        }
        upstream = {".claude-plugin/plugin.json": b"old body", loft._UPSTREAM_GUIDE: b"old body"}
        hashes = {"untouched": "same"}
        self.manifest = {"commonSha256": hashes, "packagedCommonPaths": {}}
        for name, data in self.files.items():
            source = self.source / name
            source.parent.mkdir(parents=True, exist_ok=True)
            source.write_bytes(data)
        for name, data in upstream.items():
            for parent in (self.resources, self.template):
                dest = parent / "native-chat-visuals" / name
                dest.parent.mkdir(parents=True, exist_ok=True)
                dest.write_bytes(data)
            hashes["native-chat-visuals/" + name] = loft._digest(dest)
        (self.source / "workspace.txt").write_text("private")

    def stage(self):
        loft._stage_visuals(self.resources, self.core, self.manifest)

    def test_refresh_and_repeat(self):
        old = json.dumps(self.manifest, sort_keys=True)
        self.stage()
        first = json.dumps(self.manifest, sort_keys=True)
        self.assertNotEqual(old, first)
        self.stage()
        self.assertEqual(first, json.dumps(self.manifest, sort_keys=True))
        self.assertEqual(self.manifest["commonSha256"]["untouched"], "same")
        self.assertNotIn("native-chat-visuals/" + loft._UPSTREAM_GUIDE, self.manifest["commonSha256"])
        for parent in (self.resources, self.template):
            root = parent / "native-chat-visuals"
            self.assertEqual({p.relative_to(root).as_posix(): p.read_bytes()
                              for p in root.rglob("*") if p.is_file()}, self.files)
            for name in self.files:
                self.assertEqual(self.manifest["commonSha256"]["native-chat-visuals/" + name],
                                 loft._digest(root / name))
        guide = self.source / "skills/agent-loft-chat-visuals/SKILL.md"
        guide.write_bytes(guide.read_bytes() + b"revised")
        self.stage()
        self.assertNotEqual(first, json.dumps(self.manifest, sort_keys=True))

    def test_bad_template_digest(self):
        self.manifest["commonSha256"]["native-chat-visuals/" + loft._UPSTREAM_GUIDE] = "wrong"
        with self.assertRaisesRegex(ValueError, "Unexpected server template"):
            self.stage()
