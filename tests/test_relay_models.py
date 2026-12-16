"""Offline checks for model selection and team loops in the relay client."""

from importlib.machinery import SourceFileLoader
import io
import json
from pathlib import Path
import sys
from types import ModuleType
import unittest
from unittest.mock import call, patch


class RelayModelTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        script = Path(__file__).resolve().parents[1] / "relay"
        loader = SourceFileLoader("relay_models_cli", str(script))
        cls.cli = ModuleType(loader.name)
        loader.exec_module(cls.cli)

    def submit(self, *flags):
        with patch.object(sys, "argv", ["relay", "run", "检查项目", *flags]), patch.object(
            self.cli, "request", side_effect=[{"workspace": "/test", "loop_supported": True}, {"id": "test"}]
        ) as request:
            self.cli.run(self.cli.parse_args())
            return request.call_args.args[2]

    def test_omitted_models_keep_existing_payload(self):
        self.assertEqual(self.submit()["steps"], [{"agent": a} for a in ("codex", "agy", "claude")])

    def test_loop_options_are_opt_in_and_keep_review_and_models(self):
        single_round = self.submit()
        self.assertNotIn("loop", single_round)
        self.assertNotIn("criteria", single_round)
        self.assertEqual(self.submit("--loop"), dict(single_round, loop=True))
        body = self.submit(
            "--loop", "--criteria", "测" * 1000, "--review", "--model", "claude=sonnet"
        )
        self.assertTrue(body["loop"])
        self.assertEqual(body["criteria"], "测" * 1000)
        self.assertTrue(body["review"])
        self.assertEqual(body["steps"][-1]["model"], "sonnet")

    def test_loop_never_silently_runs_once_on_older_service(self):
        with patch.object(sys, "argv", ["relay", "run", "检查项目", "--loop"]), patch.object(
            self.cli, "request", return_value={"workspace": "/test"}
        ) as request:
            with self.assertRaisesRegex(self.cli.RelayError, "更新并重启服务"):
                self.cli.run(self.cli.parse_args())
            request.assert_called_once_with("/api/state")

    def test_wait_tracks_new_rounds_without_reloading_history_each_second(self):
        current = {"id": "test", "loop": True, "round": 10, "status": "running"}
        next_round = dict(current, round=11)
        waiting = dict(next_round, status="waiting")
        detail = dict(waiting, rounds=[{"round": 10, "steps": []}])
        with patch.object(self.cli.time, "sleep"), patch.object(
            self.cli, "request", side_effect=[{"tasks": [next_round]}, {"tasks": [waiting]}, detail]
        ) as request, patch.object(sys, "stderr", io.StringIO()) as progress:
            self.assertEqual(self.cli.wait(current, quiet=False), detail)
            self.assertIn("第 10 轮", progress.getvalue())
            self.assertIn("第 11 轮", progress.getvalue())
            self.assertEqual(request.call_args_list, [
                call("/api/state"), call("/api/state"), call("/api/tasks/test")
            ])

    def test_wait_shows_full_history_when_blocked(self):
        task = {
            "id": "test", "status": "blocked", "round": 2, "loop": True, "criteria": "测试通过",
            "rounds": [{"round": 1, "steps": [{"agent": "codex", "output": "第一次核对"}]}],
            "steps": [{"agent": "codex", "output": "第二次核对", "decision": "blocked"}],
        }
        for flags in ([], ["--json"]):
            with patch.object(sys, "argv", ["relay", "wait", "test", *flags]), patch.object(
                self.cli, "request", return_value=task
            ), patch.object(sys, "stdout", io.StringIO()) as out:
                self.assertEqual(self.cli.main(), 1)
                text = out.getvalue()
                if flags:
                    self.assertEqual(json.loads(text), task)
                else:
                    self.assertIn("受阻 · 第 2 轮", text)
                    self.assertIn("验收标准 测试通过", text)
                    self.assertLess(text.index("第一次核对"), text.index("第二次核对"))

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
            ["--criteria", "测试通过"], ["--loop", "--criteria", "测" * 1001],
            ["--loop", "--agents", "codex"], ["--loop", "--relay"], ["--loop", "--parallel"],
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
