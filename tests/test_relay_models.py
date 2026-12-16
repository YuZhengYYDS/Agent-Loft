"""Offline checks for per-agent model selection in the relay client."""

from importlib.machinery import SourceFileLoader
import io
import json
from pathlib import Path
import sys
from types import ModuleType
import unittest
from unittest.mock import patch


class RelayModelTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        script = Path(__file__).resolve().parents[1] / "relay"
        loader = SourceFileLoader("relay_models_cli", str(script))
        cls.cli = ModuleType(loader.name)
        loader.exec_module(cls.cli)

    def submit(self, *flags):
        with patch.object(sys, "argv", ["relay", "run", "检查项目", *flags]), patch.object(
            self.cli, "request", side_effect=[{"workspace": "/test"}, {"id": "test"}]
        ) as request:
            self.cli.run(self.cli.parse_args())
            return request.call_args.args[2]

    def test_omitted_models_keep_existing_payload(self):
        self.assertEqual(self.submit()["steps"], [{"agent": a} for a in ("codex", "agy", "claude")])

    def test_models_apply_by_name_and_roles_by_position(self):
        body = self.submit(
            "--agents", "agy,claude,codex", "--role", "分派",
            "--model", "codex=gpt-example", "--model", "agy=Gemini Example (High)",
        )
        self.assertEqual(body["steps"], [
            {"agent": "agy", "role": "分派", "model": "Gemini Example (High)"},
            {"agent": "claude"},
            {"agent": "codex", "model": "gpt-example"},
        ])

    def test_single_and_repeated_steps(self):
        single = self.submit("--agents", "claude", "--model", "claude=sonnet")
        self.assertEqual(single["flow"], "single")
        self.assertEqual(single["steps"], [{"agent": "claude", "model": "sonnet"}])
        body = self.submit("--relay", "--agents", "claude,agy,claude", "--model", "claude=sonnet")
        self.assertEqual(body["steps"], single["steps"] + [{"agent": "agy"}] + single["steps"])

    def test_invalid_assignments_fail_before_submitting(self):
        for flags in (
            ["--model", "sonnet"], ["--model", "agy= "], ["--model", "other=test"],
            ["--model", "claude=opus=sonnet"], ["--model", "agy=one", "--model", "agy=two"],
            ["--agents", "codex", "--model", "claude=sonnet"],
        ):
            with self.subTest(flags=flags), patch.object(
                sys, "argv", ["relay", "run", "检查项目", *flags]
            ), patch.object(self.cli, "request") as request:
                with self.assertRaises(self.cli.RelayError):
                    self.cli.run(self.cli.parse_args())
                request.assert_not_called()

    def test_show_models_and_legacy_steps(self):
        task = {"id": "test", "steps": [{"agent": "codex"}, {"agent": "claude", "model": "sonnet"}]}
        for flags in ([], ["--json"]):
            with patch.object(sys, "argv", ["relay", "show", "test", *flags]), patch.object(
                self.cli, "request", return_value=task
            ), patch.object(sys, "stdout", io.StringIO()) as out:
                self.assertEqual(self.cli.main(), 0)
                if flags:
                    self.assertEqual(json.loads(out.getvalue()), task)
                else:
                    self.assertIn("Codex", out.getvalue())
                    self.assertIn("模型 sonnet", out.getvalue())


if __name__ == "__main__":
    unittest.main()
