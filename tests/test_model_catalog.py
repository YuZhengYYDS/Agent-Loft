"""Offline CLI catalog discovery and shared model preferences."""

import json
from pathlib import Path
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from unittest.mock import call, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import desk
import model_catalog


class CatalogTests(unittest.TestCase):
    def test_codex_only_lists_visible_unique_valid_slugs(self):
        rows = [
            {"slug": "gpt-test", "display_name": "Test", "visibility": "list"},
            {"slug": "gpt-test", "display_name": "Duplicate"},
            {"slug": "hidden", "visibility": "hide"},
            {"slug": "--flag"}, {"slug": 1}, None, {},
            {"slug": "fallback", "display_name": "bad\0label"},
        ]
        for catalog in (rows, {"models": rows}):
            self.assertEqual(model_catalog.parse("codex", json.dumps(catalog)), [
                {"id": "gpt-test", "label": "Test"},
                {"id": "fallback", "label": "fallback"},
            ])

    def test_agy_uses_first_tab_and_limits_results(self):
        output = "diagnostic\n\tName\nbad;id\tBad\nGemini Test (High)\t 高 \r\nfast\t\n"
        output += "".join(f"m{i}\tModel {i}\n" for i in range(300))
        choices = model_catalog.parse("agy", output)
        self.assertEqual(choices[:2], [
            {"id": "Gemini Test (High)", "label": "高"},
            {"id": "fast", "label": "fast"},
        ])
        self.assertEqual(len(choices), 256)

    def test_claude_extracts_only_models_from_the_matching_control_reply(self):
        def packet(request_id, subtype, rows):
            return json.dumps(dict(type="control_response", response=dict(
                request_id=request_id, subtype=subtype,
                response=dict(models=rows, account="private"),
            )))

        output = "\n".join([
            "diagnostic", "null", '{"type":"assistant","models":[{"value":"unrelated"}]}',
            packet("different", "success", [{"value": "unrelated"}]),
            packet("models", "error", [{"value": "error"}]),
            packet("models", "success", [
                {"value": "default", "resolvedModel": "skip"},
                {"value": "sonnet", "resolvedModel": "claude-test", "displayName": "Test",
                 "description": "private"},
                {"value": "opus[1m]"}, None,
            ]),
        ])
        self.assertEqual(model_catalog.parse("claude", output), [
            {"id": "claude-test", "label": "Test"},
            {"id": "opus[1m]", "label": "opus[1m]"},
        ])

    @patch.object(subprocess, "run")
    def test_discovery_never_sends_a_user_turn(self, run):
        for agent, flags, stdout in (
            ("codex", ["debug", "models"], b'[{"slug":"test"}]'),
            ("agy", ["models"], b"test\tTest\n"),
            ("claude", None, b""),
        ):
            executable = f"mock-{agent}.exe"
            run.return_value = subprocess.CompletedProcess([], 0, stdout=stdout)
            choices = model_catalog.discover(agent, executable)
            args = run.call_args.args[0]
            options = run.call_args.kwargs
            self.assertEqual(args[0], executable)
            self.assertFalse(Path(options["cwd"]).exists())
            self.assertGreater(options["timeout"], 0)
            self.assertEqual(options["stderr"], subprocess.DEVNULL)
            if sys.platform == "win32":
                self.assertEqual(options["creationflags"], subprocess.CREATE_NO_WINDOW)
            if flags:
                self.assertEqual(args[1:], flags)
                self.assertEqual(options["input"], b"")
                self.assertEqual(choices[0]["id"], "test")
            else:
                self.assertIn("--no-session-persistence", args)
                self.assertEqual(args[args.index("--tools") + 1], "")
                self.assertEqual(json.loads(options["input"]), {
                    "type": "control_request", "request_id": "models", "request": {"subtype": "initialize"},
                })

    @patch.object(subprocess, "run")
    def test_missing_broken_and_timed_out_clis_are_nonfatal(self, run):
        run.side_effect = [
            FileNotFoundError(), subprocess.CalledProcessError(2, "fake"),
            subprocess.TimeoutExpired("fake", 15), subprocess.CompletedProcess([], 0, stdout=b"bad json"),
        ]
        for agent in ("agy", "claude", "codex", "codex"):
            self.assertEqual(model_catalog.discover(agent, "fake.exe"), [])


class ModelPreferenceTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.directory = Path(tmp.name) / "data"
        self.mock(desk, "discover", side_effect=lambda key: key + ".exe")
        self.mock(desk, "windows_protocol", return_value=False)
        self.run = self.mock(desk.runner, "run", return_value="报告")
        self.probes = {
            key: dict(name=name, auth="ready", path=key + ".exe") for key, name in desk.NAMES.items()
        }
        self.mock(desk, "probe", side_effect=self.probes.__getitem__)
        self.catalog = self.mock(model_catalog, "discover", return_value=[])

    def mock(self, module, name, **kwargs):
        replacement = patch.object(module, name, **kwargs)
        self.addCleanup(replacement.stop)
        return replacement.start()

    def open_desk(self, check=False):
        board = desk.Desk(self.directory, check=check)
        self.addCleanup(board.close)
        return board

    def wait_refresh(self, board):
        deadline = time.monotonic() + 4
        while board.checking and time.monotonic() < deadline:
            time.sleep(0.005)
        self.assertFalse(board.checking)
        return board.state()["agents"]

    def test_auto_refresh_only_probes_ready_models_and_reuses_same_cli_cache(self):
        started, finish = threading.Event(), threading.Event()
        choices = [dict(id="sample", label="Sample")]

        def slow_catalog(*args):
            started.set()
            finish.wait(4)
            return choices

        self.probes["agy"].update(auth="missing", path="")
        self.probes["claude"].update(auth="unknown")
        self.catalog.side_effect = slow_catalog
        board = self.open_desk(check=True)
        try:
            self.assertTrue(started.wait(3))
            self.assertTrue(board.state()["agents"]["codex"]["models_loading"])
            board.refresh()  # A second click during discovery must not start another probe.
        finally:
            finish.set()
        agents = self.wait_refresh(board)
        self.catalog.assert_called_once_with("codex", "codex.exe")
        self.assertEqual(agents["codex"]["models"], choices)
        self.assertFalse(any(a["models_loading"] for a in agents.values()))
        self.assertEqual(agents["agy"]["models"], [])
        self.catalog.side_effect = None
        board.refresh()
        stale = self.wait_refresh(board)["codex"]
        self.assertEqual(stale["models"], choices)
        self.assertTrue(stale["models_stale"])
        self.probes["codex"]["path"] = "different.exe"
        board.refresh()
        changed = self.wait_refresh(board)["codex"]
        self.assertEqual(changed["models"], [])
        self.assertFalse(changed["models_stale"])
        self.assertEqual(self.catalog.call_args, call("codex", "different.exe"))
        self.catalog.return_value = choices
        board.refresh()
        self.assertEqual(self.wait_refresh(board)["codex"]["models"], choices)
        self.probes["codex"]["auth"] = "unknown"
        board.refresh()
        self.assertEqual(self.wait_refresh(board)["codex"]["models"], [])
        self.run.assert_not_called()

    def test_partial_updates_persist_outside_task_history_and_can_be_cleared(self):
        board = self.open_desk()
        initial = board.state()
        self.assertEqual(initial["model_defaults"], dict.fromkeys(desk.NAMES, ""))
        board.set_models({"agy": " custom-model "})
        expected = {"codex": "", "agy": "custom-model", "claude": "opus"}
        returned = board.set_models({"claude": "opus"})
        self.assertEqual(returned, expected)
        revision = board.state()["revision"]
        self.assertGreater(revision, initial["revision"])
        returned["agy"] = "external"
        board.set_models({"claude": "opus"})
        self.assertEqual(board.state()["revision"], revision)
        self.assertEqual(board.state()["model_defaults"], expected)
        board.close()
        restored = self.open_desk()
        self.assertEqual(restored.state()["model_defaults"], expected)
        self.assertEqual(restored.state()["tasks"], [])
        restored.set_models({"agy": ""})
        self.assertEqual(self.open_desk().state()["model_defaults"], dict(expected, agy=""))

    def test_invalid_updates_and_failed_writes_leave_preferences_intact(self):
        board = self.open_desk()
        expected = board.set_models({"codex": "previous"})
        revision = board.state()["revision"]
        for invalid in (None, [], {"unknown": ""}, {"agy": "new", "codex": "--invalid"}):
            with self.assertRaises(ValueError):
                board.set_models(invalid)
        with patch.object(Path, "replace", side_effect=OSError("failed")), self.assertRaises(OSError):
            board.set_models({"claude": "opus"})
        self.assertEqual(board.state()["model_defaults"], expected)
        self.assertEqual(board.state()["revision"], revision)
        self.assertEqual(list(self.directory.iterdir()), [board.models_file])
        self.assertEqual(self.open_desk().state()["model_defaults"], expected)
        for damaged in ("{", '{"codex":"--flag","agy":"valid"}'):
            board.models_file.write_text(damaged, encoding="utf-8")
            self.assertEqual(self.open_desk().state()["model_defaults"], dict.fromkeys(desk.NAMES, ""))

    def test_new_tasks_snapshot_defaults_and_respect_explicit_overrides(self):
        board = self.open_desk()
        board.set_models({"codex": "manager", "agy": "worker", "claude": "reviewer"})
        self.run.side_effect = lambda *args, **kw: '{"agy":"甲","claude":"乙"}' if kw["dispatch"] else "报告"
        task = board.create(dict(
            prompt="核对报告", cwd=str(self.directory.parent), review=True,
            steps=[{"agent": "codex"}, {"agent": "agy", "model": ""}, {"agent": "claude", "model": "custom"}],
        ))
        tid = task["id"]

        def wait_for(task_id, status):
            with board.changed:
                self.assertTrue(board.changed.wait_for(lambda: board.jobs[task_id]["status"] == status, 4))

        wait_for(tid, "waiting")
        board.set_models({"codex": "new-manager", "agy": "new-worker"})
        board.action(tid, "continue", {})
        wait_for(tid, "succeeded")
        self.assertCountEqual([c.kwargs["model"] for c in self.run.call_args_list],
                              ["manager", "manager", "", "custom"])
        for agent, expected in (("claude", "custom"), ("agy", "new-worker")):
            child = board.action(tid, "follow", {"index": 2, "question": "补充", "agent": agent})
            wait_for(child["id"], "succeeded")
            self.assertEqual(self.run.call_args.kwargs["model"], expected)


if __name__ == "__main__":
    unittest.main()
