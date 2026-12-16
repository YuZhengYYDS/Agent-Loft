"""Offline integration tests. No installed agents or API calls required."""

import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from unittest.mock import Mock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import runner
import desk


SESSION = "00000000-0000-0000-0000-000000000001"
PROMPT = '任务\n--help $(echo unsafe) "hello"'


class RunnerTests(unittest.TestCase):
    threaded = os.name == "nt"

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.path = Path(self.tmp.name)
        self.executable = self.path / "fake agent"
        self.log = []
        self.stop = threading.Event()
        if self.threaded:
            self.executable = self.executable.with_suffix(".exe")
            logs = []
            start = subprocess.Popen

            def check_logs_removed():
                deadline = time.monotonic() + 2
                for log in logs:
                    while log.exists() and time.monotonic() < deadline:
                        time.sleep(0.01)
                    self.assertFalse(log.exists(), "Temporary agent diagnostics survived teardown")

            self.addCleanup(check_logs_removed)

            def python_cli(args, **options):
                # Replace only the test executable with Python. Do not disturb
                # taskkill on a Windows host. No batch files or shell required.
                if args[0] != str(self.executable):
                    return start(args, **options)
                self.assertFalse(options.get("shell", False))
                self.assertNotIn("pass_fds", options)
                if "--log-file" in args:
                    logs.append(Path(args[args.index("--log-file") + 1]))
                proc = start([sys.executable, "-X", "utf8", *args], **options)
                self.addCleanup(proc.wait, 5)
                return proc

            for mock in (
                patch.object(runner, "WINDOWS", True),
                patch.object(subprocess, "Popen", python_cli),
            ):
                mock.start()
                self.addCleanup(mock.stop)

    def script(self, body):
        self.executable.write_text(
            "#!/usr/bin/env python3\nimport os, sys, json, signal, time\n" + body + "\n",
            encoding="utf-8",
        )
        self.executable.chmod(0o700)

    def simulate(self, *events):
        self.script(
            'with open("args", "w") as f: json.dump([sys.argv[1:], sys.stdin.read()], f)\n'
            + 'print("noise from startup")\n'
            + f"for e in {events!r}: print(json.dumps(e, ensure_ascii=False))"
        )

    def invoke(self, name, mode="plan", session=SESSION, prompt=PROMPT, **options):
        return runner.run(
            name,
            str(self.executable),
            str(self.path),
            prompt,
            mode,
            session,
            lambda *event: self.log.append(event),
            self.stop,
            **options,
        )

    def inputs(self):
        return json.loads((self.path / "args").read_text())

    def test_model_is_one_argument_on_resumed_turns(self):
        for agent, model, event in (
            ("codex", "org/gpt_5.4+mini@v2:latest", {"type": "turn.completed"}),
            ("claude", "opus[1m]", {"type": "result", "subtype": "success", "result": "ok"}),
            ("agy", "Gemini 4 Neon (High)", {"event": "result", "result": {"status": "SUCCESS", "response": "ok"}}),
        ):
            with self.subTest(agent=agent):
                events = [event]
                if agent == "codex":
                    events.insert(0, {"type": "item.completed", "item": {"type": "agent_message", "text": "ok"}})
                self.simulate(*events)
                self.assertEqual(self.invoke(agent, model=" " + model + " "), "ok")
                args, stdin = self.inputs()
                self.assertEqual(args.count("--model"), 1)
                self.assertEqual(args[args.index("--model") + 1], model)
                self.assertLess(args.index("--model"), args.index(SESSION))
                self.assertNotIn(model, stdin)
                self.assertNotIn(PROMPT, args)

    def test_dispatch_and_text_retry_keep_flags_and_stdin(self):
        for name in ("agy", "claude", "codex"):
            for options in ({"dispatch": True}, {"text_only": True}, {"dispatch": True, "text_only": True}):
                with self.subTest(name=name, options=options):
                    command = (name, name, PROMPT, "edit", "")
                    default = runner._command(*command, **options)
                    self.assertNotIn("--model", default[0])
                    self.assertEqual(default, runner._command(*command, model="", **options))
                    args, stdin = runner._command(*command, model="test-id", **options)
                    i = args.index("--model")
                    self.assertEqual(args.pop(i), "--model")
                    self.assertEqual(args.pop(i), "test-id")
                    self.assertEqual((args, stdin), default)

    def test_validate_model_before_start(self):
        self.assertEqual(runner.validate_model(""), "")
        self.assertEqual(runner.validate_model("  "), "")
        self.assertEqual(runner.validate_model("a" * 160), "a" * 160)
        self.script("raise AssertionError")
        with patch("runner.subprocess.Popen") as start:
            for value in (
                None, False, [], {}, 1, "a" * 161, "--help", "x --help", "x\0y", "x\ny",
                "x\r", "\tx", "x;echo", "x$(echo)", "y|z", 'id"', "../x", "模型",
            ):
                with self.subTest(value=value), self.assertRaisesRegex(ValueError, "模型"):
                    self.invoke("codex", model=value)
            start.assert_not_called()

    def test_unavailable_model_diagnostics_are_redacted(self):
        for name, event in (
            ("codex", {"type": "turn.failed", "error": {"message": "The 'private' model is not supported."}}),
            ("agy", {"event": "result", "result": {
                "status": "ERROR", "error": 'invalid model selection (--model "private" --effort "")',
            }}),
            ("claude", {"type": "result", "is_error": True, "permission_denials": [{"tool_name": "Read"}],
                        "result": "There's an issue with the selected model (private). It may not exist."}),
        ):
            with self.subTest(name=name):
                self.simulate(event)
                with self.assertRaisesRegex(RuntimeError, "模型不可用") as caught:
                    self.invoke(name, model="private")
                self.assertNotIn("private", str(caught.exception))
                self.assertNotIsInstance(caught.exception, runner.ToolDenied)
                self.assertEqual(self.log, [])
        self.assertIn("模型不可用", runner._diagnosis("model_not_found", 1))
        self.assertIn("额度", runner._diagnosis("quota exceeded for unavailable model", 1))
        self.assertIn("网络", runner._diagnosis("model request timed out", 1))

    def test_codex(self):
        self.simulate(
            {"type": "thread.started", "thread_id": SESSION},
            {"type": "item.completed", "item": {"type": "reasoning", "text": "private"}},
            {"type": "item.completed", "item": {"type": "agent_message", "text": "开始处理"}},
            {"type": "item.started", "item": {"type": "command_execution", "command": "private"}},
            {"type": "item.completed", "item": {"type": "agent_message", "text": "已完成"}},
            {"type": "turn.completed"},
        )
        self.assertEqual(self.invoke("codex"), "已完成")
        args, stdin = self.inputs()
        self.assertEqual(args[-3:], ["resume", SESSION, "-"])
        self.assertIn("read-only", args)
        self.assertEqual(stdin, PROMPT)
        self.assertEqual(self.log, [("session", SESSION), ("message", "开始处理"), ("tool", "执行命令")])

    def test_claude(self):
        self.simulate(
            {"type": "system", "session_id": SESSION},
            {
                "type": "assistant",
                "message": {
                    "content": [
                        {"type": "thinking", "thinking": "private"},
                        {"type": "text", "text": "先检查"},
                        {"type": "tool_use", "name": "Read", "input": "private"},
                    ]
                },
            },
            {"type": "assistant", "message": {"content": [{"type": "text", "text": "完成"}]}},
            {"type": "result", "session_id": SESSION, "subtype": "success", "result": "完成"},
        )
        self.assertEqual(self.invoke("claude"), "完成")
        args, stdin = self.inputs()
        self.assertEqual(args[-2:], ["--resume", SESSION])
        self.assertIn("plan", args)
        self.assertIn("Read,Glob,Grep", args)
        self.assertEqual(stdin, PROMPT)
        self.assertEqual(self.log, [("session", SESSION), ("message", "先检查"), ("tool", "读取文件")])

    def test_agy(self):
        self.simulate(
            {"event": "init", "conversation_id": SESSION},
            {
                "event": "step_update",
                "step_update": {"step_type": "agent_response", "text_delta": "正在"},
            },
            {
                "event": "step_update",
                "step_update": {"step_type": "agent_response", "text_delta": "查找"},
            },
            *[
                {
                    "event": "step_update",
                    "step_update": {
                        "step_index": 3,
                        "step_type": "tool",
                        "tool_name": "grep_search",
                        "tool_info": {"output": "private"},
                        "state": state,
                    },
                }
                for state in ("ACTIVE", "DONE")
            ],
            {"event": "result", "result": {"status": "SUCCESS", "response": "答案\n"}},
        )
        self.assertEqual(self.invoke("agy", mode="edit"), "答案")
        args, stdin = self.inputs()
        self.assertEqual(args[-2:], ["--conversation", SESSION])
        self.assertIn("--sandbox", args)
        self.assertIn("accept-edits", args)
        settings = json.loads(args[args.index("--settings") + 1])
        if self.threaded:
            self.assertEqual(settings, {})
        else:
            self.assertEqual(settings, {"permissions": {"allow": ["command(regex:^ls -la$)"]}})
        self.assertEqual(json.loads(stdin), {"event": "user", "message": {"content": PROMPT}})
        self.assertEqual(self.log, [("session", SESSION), ("message", "正在查找"), ("tool", "搜索内容")])

    def test_abort_on_wrong_session(self):
        self.simulate({"type": "thread.started", "thread_id": SESSION[:-1] + "2"})
        with self.assertRaisesRegex(RuntimeError, "不一致"):
            self.invoke("codex")
        with self.assertRaisesRegex(RuntimeError, "无效"):
            self.invoke("codex", session="--last")

    def test_failure_and_private_logs(self):
        self.script(
            'print("token private" * 20000, file=sys.stderr)\n'
            'print(json.dumps({"event":"result", "result":{"status":"ERROR",'
            '"error":"quota private", "response":"private"}}))'
        )
        with self.assertRaisesRegex(RuntimeError, "额度") as caught:
            self.invoke("agy")
        self.assertNotIn("private", str(caught.exception))
        self.assertEqual(self.log, [])

    def test_partial_output_not_promoted_to_success(self):
        self.simulate({"type": "item.completed", "item": {"type": "agent_message", "text": "部分回复"}})
        with self.assertRaisesRegex(RuntimeError, "完整"):
            self.invoke("codex")

    def test_turn_completion_precedes_process_teardown(self):
        turns = {
            "codex": [
                {"type": "item.completed", "item": {"type": "agent_message", "text": "done"}},
                {"type": "turn.completed"},
            ],
            "agy": [{"event": "result", "result": {"status": "SUCCESS", "response": "done"}}],
            "claude": [{"type": "result", "subtype": "success", "result": "done"}],
        }
        for name, events in turns.items():
            with self.subTest(name=name):
                # The child waits for us to acknowledge its result before it can exit.
                self.script(
                    "sys.stdin.read()\n"
                    f"for event in {events!r}: print(json.dumps(event), flush=True)\n"
                    "deadline = time.monotonic() + 3\n"
                    f"while not os.path.exists('{name}.ack'):\n"
                    "    if time.monotonic() > deadline: sys.exit(1)\n"
                    "    time.sleep(.01)\n"
                    'print("trailing chatter" * 60000, flush=True)\n'
                    'print("diagnostics" * 60000, file=sys.stderr, flush=True)\n'
                    f"open('{name}.exit', 'w').close()"
                )
                with patch.object(runner, "TIMEOUT", 2):
                    self.assertEqual(self.invoke(name), "done")
                (self.path / f"{name}.ack").touch()
                deadline = time.monotonic() + 3
                while not (self.path / f"{name}.exit").exists():
                    self.assertLess(time.monotonic(), deadline)
                    time.sleep(.02)

    def test_agy_private_diagnostics(self):
        self.script(
            'sys.stdin.read()\n'
            'path = sys.argv[sys.argv.index("--log-file") + 1]\n'
            'with open(path, "a") as f:\n'
            "    f.write('private token ' * 4680 + 'Print mode: soft-denying tool confirmation \"Bash\" at step 2\\n')\n"
            'print(json.dumps({"event":"result","result":{"status":"ERROR","error":"private"}}))'
        )
        with self.assertRaises(runner.ToolDenied) as caught:
            self.invoke("agy")
        self.assertEqual(caught.exception.code, "agy_bash_denied")
        self.assertIn("非交互模式下自动拒绝", str(caught.exception))
        self.assertNotIn("private", str(caught.exception))
        self.assertEqual(self.log, [])
        self.assertEqual(list(self.path.iterdir()), [self.executable])

    def test_print_mode_denial_through_real_runner_and_coordinator(self):
        self.script(
            'sys.stdin.read()\n'
            'rules = json.loads(sys.argv[sys.argv.index("--settings") + 1]).get("permissions", {})\n'
            'with open("attempts", "a") as f: f.write(json.dumps(rules) + "\\n")\n'
            'if "deny" in rules:\n'
            '    print(json.dumps({"event":"result","result":{"status":"SUCCESS","response":"分析报告"}}))\n'
            'else:\n'
            '    with open(sys.argv[sys.argv.index("--log-file") + 1], "a") as f:\n'
            '        f.write(\'Print mode: soft-denying tool confirmation "Bash" at step 2\\n\')\n'
            '    print(json.dumps({"event":"result","result":{"status":"ERROR","error":"raw-cli-error-for-redaction"}}))\n'
            '    sys.exit(1)'
        )
        with patch.object(desk, "discover", return_value=str(self.executable)):
            board = desk.Desk(self.path / "data", check=False)
        self.addCleanup(board.close)
        job = board.create(
            dict(cwd=str(self.path), flow="single", mode="plan", prompt="分析", steps=[dict(agent="agy")])
        )
        deadline = time.monotonic() + 5
        while job["status"] in desk.ACTIVE and time.monotonic() < deadline:
            time.sleep(0.01)
            job = board.get(job["id"])
        self.assertEqual(job["status"], "succeeded", job)
        self.assertEqual(job["steps"][0]["output"], "分析报告")
        self.assertEqual([a["code"] for a in job["alerts"]], ["agy_bash_denied"])
        self.assertIn("自动拒绝", job["alerts"][0]["message"])
        self.assertNotIn("raw-cli-error-for-redaction", json.dumps(job))
        first, retry = map(json.loads, (self.path / "attempts").read_text().splitlines())
        self.assertNotIn("deny", first)
        self.assertNotIn("allow", retry)
        self.assertIn("command(*)", retry["deny"])

    def test_denial_classification(self):
        self.simulate({"event":"result","result":{"status":"ERROR","error":"Bash permission denied"}})
        with self.assertRaises(runner.ToolDenied):
            self.invoke("agy")
        self.simulate({"event":"result","result":{"status":"ERROR","error":"sandbox enabled, network timeout"}})
        with self.assertRaisesRegex(RuntimeError, "网络"):
            self.invoke("agy")
        self.simulate(
            {"event":"step_update","step_update":{"step_type":"agent_response","text_delta":"partial"}},
            {"event":"result","result":{"status":"SUCCESS","response":"partial","finished_reason":"print_timeout"}},
        )
        with self.assertRaisesRegex(RuntimeError, "网络"):
            self.invoke("agy")

    def test_command_error_without_print_mode_marker(self):
        # Redacted command error from a failed turn. No "Bash" in this payload.
        detail = ('permission check failed for command "ls -la /项目/private": '
                  'user denied permission to run command:\nls -la /项目/private')
        self.simulate({"event": "result", "result": {"status": "ERROR", "error": detail}})
        with self.assertRaises(runner.ToolDenied) as caught:
            self.invoke("agy")
        self.assertEqual(caught.exception.code, "agy_bash_denied")
        self.assertNotIn("自动拒绝", str(caught.exception))
        self.assertNotIn("private", str(caught.exception))

    def test_agy_file_permission_result_is_redacted(self):
        target = "/private workspace/login/.git/HEAD"
        message = (
            f'permission check failed for read_file "{target}": user denied permission for read_file({target})'
            "\nDo not attempt to circumvent the permission check."
        )
        for fields in ({"error": message}, {"detail": message}, {"error": {"message": message}}):
            with self.subTest(fields=fields):
                self.simulate({
                    "event": "result",
                    "result": {"status": "ERROR", "response": "I completed the request.", **fields},
                })
                with self.assertRaises(runner.ToolDenied) as caught:
                    self.invoke("agy")
                error = caught.exception
                self.assertEqual((error.code, error.tool), ("agy_tool_denied", "read_file"))
                self.assertIn("读取文件", str(error))
                self.assertIn(".git", str(error))
                self.assertNotIn("自动拒绝", str(error))
                self.assertNotIn("private workspace", str(error))
                self.assertNotIn("HEAD", str(error))
                self.assertEqual(self.log, [])

    def test_agy_streaming_tool_error_keeps_only_known_labels(self):
        for target, in_git in (
            (r"C:\workspace (demo)\.git\refs\heads\private", True),
            ("/workspace/.github/private", False),
            ("/workspace/.gitignore", False),
        ):
            with self.subTest(target=target):
                self.log.clear()
                self.simulate(
                    {
                        "event": "step_update",
                        "step_update": {
                            "step_type": "tool",
                            "tool_name": "write_file",
                            "error": "tool failed",
                            "tool_info": {"error": {
                                "type": "PERMISSION_DENIED",
                                "message": f"user denied permission for write_file({target})",
                            }},
                        },
                    },
                    {"event": "result", "result": {"status": "ERROR", "response": "private"}},
                )
                with self.assertRaises(runner.ToolDenied) as caught:
                    self.invoke("agy", mode="edit")
                self.assertEqual(caught.exception.tool, "write_file")
                self.assertIn("写入文件", str(caught.exception))
                self.assertEqual(".git" in str(caught.exception), in_git)
                self.assertNotIn("private", str(caught.exception))
                self.assertEqual(self.log, [("tool", "写入文件")])

    def test_agy_model_text_and_tool_output_are_not_diagnostics(self):
        prose = "user denied permission for read_file(/private/.git/HEAD)"
        self.simulate(
            {"event": "step_update", "step_update": {
                "step_type": "tool", "tool_name": "read_file",
                "tool_info": {"output": prose, "error": {"output": prose}},
            }},
            {"event": "result", "result": {
                "status": "ERROR", "response": prose, "error": {"metadata": prose},
            }},
        )
        with self.assertRaises(RuntimeError) as caught:
            self.invoke("agy")
        self.assertNotIsInstance(caught.exception, runner.ToolDenied)
        self.assertNotIn("private", str(caught.exception))
        self.assertEqual(self.log, [("tool", "读取文件")])
        self.simulate({"event": "result", "result": {"status": "SUCCESS", "response": prose}})
        self.assertEqual(self.invoke("agy"), prose)

    def test_agy_file_denial_requires_matching_automatic_marker(self):
        message = "user denied permission for read_file(/private/.git/HEAD)"
        for tool in ("read_file", "Bash"):
            with self.subTest(tool=tool):
                self.script(
                    'sys.stdin.read()\n'
                    f'print(\'Print mode: soft-denying tool confirmation "{tool}" at step 2\', file=sys.stderr)\n'
                    f'print(json.dumps({{"event":"result","result":{{"status":"ERROR","error":{message!r}}}}}))'
                )
                with self.assertRaises(runner.ToolDenied) as caught:
                    self.invoke("agy")
                self.assertEqual("自动拒绝" in str(caught.exception), tool == "read_file")
                self.assertIn(".git", str(caught.exception))

    def test_final_auth_or_quota_failure_beats_earlier_denial(self):
        for agent in ("agy", "claude"):
            for message, label in (("login required", "登录"), ("quota exhausted", "额度")):
                with self.subTest(agent=agent, message=message):
                    if agent == "agy":
                        self.simulate(
                            {"event": "step_update", "step_update": {
                                "step_type": "tool", "tool_name": "Bash", "error": "Approval required"}},
                            {"event": "result", "result": {"status": "ERROR", "error": message}},
                        )
                    else:
                        self.simulate({"type": "result", "is_error": True, "errors": [message],
                                       "permission_denials": [{"tool_name": "Read"}]})
                    with self.assertRaisesRegex(RuntimeError, label) as caught:
                        self.invoke(agent)
                    self.assertNotIsInstance(caught.exception, runner.ToolDenied)

    @unittest.skipIf(os.name == "nt", "POSIX file descriptor fallback")
    def test_restricted_log_is_private_and_cleaned_on_failure(self):
        with patch("runner.open", side_effect=PermissionError()):
            with self.assertRaisesRegex(RuntimeError, "中断"):
                with runner._private_log() as (log, path, fds):
                    self.assertEqual(fds, ())
                    folder = Path(path).parent
                    self.assertEqual(folder.stat().st_mode & 0o077, 0)
                    self.assertEqual(Path(path).stat().st_mode & 0o077, 0)
                    raise RuntimeError("中断")
        self.assertFalse(folder.exists())

    def test_agy_non_shell_tool_denial(self):
        # Plan mode may refuse file tools too, not only Bash.
        self.script(
            'sys.stdin.read()\n'
            'path = sys.argv[sys.argv.index("--log-file") + 1]\n'
            'with open(path, "a") as f:\n'
            "    f.write('Print mode: soft-denying tool confirmation \"view_file\" at step 1\\n')\n"
            'print(json.dumps({"event":"result","result":{"status":"ERROR","error":"private"}}))'
        )
        with self.assertRaises(runner.ToolDenied) as caught:
            self.invoke("agy")
        self.assertEqual(caught.exception.code, "agy_tool_denied")
        self.assertIn("读取文件", str(caught.exception))
        self.assertNotIn("private", str(caught.exception))
        self.simulate(
            {
                "event": "step_update",
                "step_update": {
                    "step_index": 1,
                    "step_type": "tool",
                    "tool_name": "write_to_file",
                    "tool_info": {"error": "Approval required", "output": "private"},
                },
            },
            {"event": "result", "result": {"status": "ERROR", "error": "private"}},
        )
        with self.assertRaises(runner.ToolDenied) as caught:
            self.invoke("agy")
        self.assertEqual(caught.exception.code, "agy_tool_denied")
        self.assertIn("写入文件", str(caught.exception))

    def test_denied_tool_name_never_reaches_message(self):
        error = runner.ToolDenied("agy", 'x" ; rm -rf / private')
        self.assertEqual(error.tool, "tool")
        self.assertNotIn("private", str(error))
        self.assertEqual(runner.ToolDenied().code, "agy_bash_denied")

    def test_claude_permission_denials(self):
        denied = {
            "type": "result",
            "subtype": "error_during_execution",
            "is_error": True,
            "errors": ["private"],
            "permission_denials": [{"tool_name": "Bash", "tool_input": {"command": "private"}}],
        }
        self.simulate(denied)
        with self.assertRaises(runner.ToolDenied) as caught:
            self.invoke("claude")
        self.assertEqual(caught.exception.code, "claude_bash_denied")
        self.assertNotIn("private", str(caught.exception))
        # A quota failure must surface as quota, even if a tool was refused earlier.
        self.simulate(dict(denied, errors=["usage limit reached"]))
        with self.assertRaisesRegex(RuntimeError, "额度") as caught:
            self.invoke("claude")
        self.assertNotIsInstance(caught.exception, runner.ToolDenied)
        # Success with refusals along the way is still a success.
        self.simulate(dict(denied, subtype="success", is_error=False, result="完成"))
        self.assertEqual(self.invoke("claude"), "完成")

    def test_codex_permission_text_is_not_a_tool_denial(self):
        self.simulate({"type": "turn.failed", "error": "Permission denied (os error 13)"})
        with self.assertRaisesRegex(RuntimeError, "权限") as caught:
            self.invoke("codex")
        self.assertNotIsInstance(caught.exception, runner.ToolDenied)

    def test_text_only_and_dispatch_flags(self):
        def command(name, **options):
            return runner._command(name, name, PROMPT, "edit", "", **options)
        low = 'model_reasoning_effort="low"'
        self.assertNotIn(low, command("codex")[0])
        self.assertIn(low, command("codex", dispatch=True)[0])
        for name in ("agy", "claude", "codex"):
            args, data = command(name, text_only=True, dispatch=True)
            self.assertIn("不调用任何工具", data.decode())
            if name != "codex":
                self.assertNotIn(low, args)
            if name == "codex":
                self.assertIn("read-only", args)
            elif name == "claude":
                self.assertEqual(args[args.index("--tools") + 1], "")
            else:
                self.assertIn("--sandbox", args)
                rules = json.loads(args[args.index("--settings") + 1])["permissions"]
                self.assertNotIn("allow", rules)
                self.assertIn("command(*)", rules["deny"])

    def test_unexpected_tools_abort_text_only(self):
        for name, event in {
            "agy": {"event":"step_update", "step_update":{"step_type":"tool","tool_name":"Bash"}},
            "claude": {"type":"assistant","message":{"content":[{"type":"tool_use","name":"Read"}]}},
            "codex": {"type":"item.started","item":{"type":"command_execution"}},
        }.items():
            self.simulate(event)
            with self.assertRaisesRegex(RuntimeError, "纯文本"):
                self.invoke(name, text_only=True)

    def test_stop_during_command_preparation_skips_process_launch(self):
        self.script("pass")
        command = runner._command

        def prepare(*args, **kwargs):
            result = command(*args, **kwargs)
            self.stop.set()
            return result

        with patch.object(runner, "_command", prepare), patch.object(subprocess, "Popen") as launch:
            with self.assertRaisesRegex(RuntimeError, "已停止"):
                self.invoke("agy", model="gemini-test")
            launch.assert_not_called()

    def test_stop_while_blocked_on_stdin_and_kill_descendant(self):
        if os.name == "nt":
            child = 'import time; open("running","w").close(); time.sleep(1.15); open("leaked","w").close()'
            self.script(
                f'import subprocess\nsubprocess.Popen([sys.executable, "-c", {child!r}])\n'
                "time.sleep(10)"
            )
        elif self.threaded:
            # On POSIX, simulate the taskkill-unavailable fallback.
            self.script('open("running","w").close()\ntime.sleep(10)')
        else:
            self.script(
                "if not os.fork():\n"
                "    signal.signal(signal.SIGTERM, signal.SIG_IGN)\n"
                '    open("running","w").close()\n'
                "    time.sleep(1.15)\n"
                '    open("leaked","w").close()\n'
                "else: time.sleep(10)"
            )

        def stop_when_ready():
            deadline = time.monotonic() + 5
            while not (self.path / "running").exists() and time.monotonic() < deadline:
                time.sleep(0.02)
            self.cancelled_at = time.monotonic()
            self.stop.set()

        watcher = threading.Thread(target=stop_when_ready)
        watcher.start()
        with self.assertRaisesRegex(RuntimeError, "已停止"):
            self.invoke("claude", prompt="x" * 1024 * 1024)
        watcher.join()
        self.assertLess(time.monotonic() - self.cancelled_at, 2)
        self.assertTrue((self.path / "running").exists())
        time.sleep(max(0, self.cancelled_at + 1.3 - time.monotonic()))
        self.assertFalse((self.path / "leaked").exists())

    def test_timeout(self):
        self.script("time.sleep(10)")
        with patch.object(runner, "TIMEOUT", 0.1), self.assertRaisesRegex(RuntimeError, "超时"):
            self.invoke("codex", session="")

    def test_full_duplex_utf8_pipes(self):
        self.script(
            'sys.stderr.buffer.write(b"private" * 200000)\n'
            'sys.stderr.flush()\n'
            'data = sys.stdin.buffer.read().decode("utf-8")\n'
            'print(json.dumps({"type":"result", "subtype":"success", "result":data}))'
        )
        prompt = PROMPT * 12000
        with patch.object(runner, "TIMEOUT", 6):
            self.assertEqual(self.invoke("claude", prompt=prompt), prompt)


@unittest.skipIf(os.name == "nt", "Native Windows already uses the threaded transport")
class ThreadedRunnerTests(RunnerTests):
    """Exercise the same Windows transport and stream parsers on POSIX CI."""

    threaded = True


class WindowsSafetyTests(unittest.TestCase):
    def test_tree_cancellation_falls_back_to_direct_child(self):
        proc = Mock(pid=12345)
        proc.poll.return_value = None
        root = Path.cwd()
        with patch.object(runner, "WINDOWS", True), patch.dict(os.environ, SystemRoot=str(root)):
            with patch.object(subprocess, "run", side_effect=OSError) as kill:
                runner._terminate(proc)
        self.assertEqual(
            kill.call_args.args[0],
            [str(root / "System32/taskkill.exe"), "/PID", "12345", "/T", "/F"],
        )
        self.assertFalse(kill.call_args.kwargs.get("shell", False))
        proc.kill.assert_called_once()
        proc.wait.assert_called_once()

    def test_reject_batch_scripts_relative_paths_and_missing_binaries(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(runner, "WINDOWS", True):
            script = Path(tmp) / "cli.cmd"
            script.touch()
            with patch.object(subprocess, "Popen") as popen:
                for path in (str(script), "cli.exe", str(script.with_suffix(".exe"))):
                    with self.assertRaisesRegex(RuntimeError, "exe"):
                        runner.run("codex", path, tmp, PROMPT, "edit", "", None, threading.Event())
                popen.assert_not_called()


if __name__ == "__main__":
    unittest.main()
