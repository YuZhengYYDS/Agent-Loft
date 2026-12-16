"""Coordinator integration tests with real worker threads and no agent subprocesses."""

from collections import Counter
from importlib.machinery import SourceFileLoader
import io
import json
from pathlib import Path
import sys
import tempfile
import threading
import time
from types import ModuleType, SimpleNamespace
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import desk


SESSION = "00000000-0000-0000-0000-000000000001"
ROSTER = [
    {"agent": "codex", "role": "优先评估风险"},
    {"agent": "agy", "role": "实现按钮"},
    {"agent": "claude", "role": "检查颜色"},
]


class RelayTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        script = Path(__file__).resolve().parents[1] / "relay"
        loader = SourceFileLoader("relay_cli", str(script))
        cls.cli = ModuleType(loader.name)
        loader.exec_module(cls.cli)

    def test_permissions_and_review_are_explicit_in_submissions(self):
        for flags, mode in (([], "edit"), (["--edit"], "edit"), (["--plan"], "plan")):
            with self.subTest(flags=flags), patch.object(
                sys, "argv", ["relay", "run", "检查项目", "--review", *flags]
            ), patch.object(self.cli, "request") as request:
                request.side_effect = [{"workspace": "/test"}, {"id": "test"}]
                self.cli.run(self.cli.parse_args())
                endpoint, _, body = request.call_args.args
                self.assertEqual(endpoint, "/api/tasks")
                self.assertEqual(body["mode"], mode)
                self.assertTrue(body["review"])

    def test_permissions_are_mutually_exclusive(self):
        with patch.object(sys, "argv", ["relay", "run", "检查项目", "--plan", "--edit"]):
            with patch.object(sys, "stderr", io.StringIO()), self.assertRaises(SystemExit) as err:
                self.cli.parse_args()
            self.assertEqual(err.exception.code, 2)


class DeskTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.data = Path(tmp.name) / "data"
        self.cwd = Path(tmp.name).resolve() / "workspace"
        self.cwd.mkdir()
        self.calls = []
        self.responses = {"codex": ['{"claude":"核对乙","agy":"完成甲"}', "汇总"]}
        for mock in (
            patch.object(desk, "discover", lambda key: "/fake/" + key),
            patch.object(desk.runner, "run", self.fake_run),
        ):
            mock.start()
            self.addCleanup(mock.stop)
        self.start_desk()

    def start_desk(self):
        self.desk = desk.Desk(directory=self.data, check=False)
        self.addCleanup(self.desk.close)

    def fake_run(
        self, agent, executable, cwd, prompt, mode, session, emit, stop, *,
        text_only=False, dispatch=False, model="",
    ):
        call = SimpleNamespace(
            agent=agent, cwd=cwd, prompt=prompt, mode=mode, session=session, model=model,
            text_only=text_only, dispatch=dispatch,
        )
        self.calls.append(call)
        emit("session", SESSION)
        emit("tool", "检查")
        emit("message", "处理中")
        responses = self.responses.get(agent)
        reply = responses.pop(0) if responses else agent + "-report"
        if isinstance(reply, Exception):
            raise reply
        return reply(stop) if callable(reply) else reply

    def create(self, **params):
        data = dict(cwd=str(self.cwd), prompt="项目检查", flow="team", steps=ROSTER)
        data.update(params)
        return self.desk.create(data)["id"]

    def direct(self, agent="claude", model="", **params):
        return self.create(flow="single", steps=[{"agent": agent, "model": model}], **params)

    def wait(self, tid, expected="succeeded"):
        deadline = time.monotonic() + 4
        while time.monotonic() < deadline:
            task = self.desk.get(tid)
            if task["status"] not in ("queued", "running"):
                self.assertEqual(task["status"], expected, task)
                return task
            time.sleep(0.005)
        self.fail(f"Timed out waiting for {tid}")

    def test_team_default_allows_edits_in_dispatch_parallel_work_and_summary(self):
        # Both members must actually start before either can finish.
        both = threading.Barrier(2, timeout=2)

        def worker(name):
            def run(_):
                both.wait()
                return name + "-report"

            return run

        for name in ("agy", "claude"):
            self.responses[name] = [worker(name)]
        task = self.wait(self.create())
        self.assertEqual(task["mode"], "edit")
        self.assertTrue(all(s["mode"] == "edit" for s in task["steps"]))
        self.assertEqual([s["phase"] for s in task["steps"]], ["dispatch", "work", "work", "summary"])
        self.assertEqual([s["role"] for s in task["steps"][1:-1]], ["完成甲", "核对乙"])
        first, *workers, last = self.calls
        self.assertEqual([c.dispatch for c in self.calls], [True, False, False, False])
        self.assertEqual(
            (first.agent, first.mode, last.agent, last.mode), ("codex", "edit", "codex", "edit")
        )
        for member in ROSTER:
            self.assertIn(member["role"], first.prompt)
        self.assertEqual({c.agent: c.mode for c in workers}, {"agy": "edit", "claude": "edit"})
        for c in workers:
            self.assertIn("完成甲" if c.agent == "agy" else "核对乙", c.prompt)
            self.assertNotIn("-report", c.prompt)
            self.assertIn(c.agent + "-report", last.prompt)
            self.assertEqual(c.cwd, str(self.cwd))
        self.assertEqual(task["steps"][-1]["output"], "汇总")
        for step in task["steps"]:
            self.assertEqual([e["kind"] for e in step["events"]], ["tool", "message"])

    def test_invalid_delegation_never_reaches_workers(self):
        for invalid in (
            "invalid",
            '{"agy":"one"}',
            '{"agy":"A","claude":"B","extra":"C"}',
            '{"agy":"","claude":"B"}',
            '{"agy":{"mode":"edit"},"claude":"B"}',
        ):
            with self.subTest(response=invalid):
                self.responses["codex"] = [invalid]
                task = self.wait(self.create(), "failed")
                self.assertEqual(
                    [s["status"] for s in task["steps"]],
                    ["failed", "cancelled", "cancelled", "cancelled"],
                )
        self.assertEqual([c.agent for c in self.calls], ["codex"] * 5)

    def test_loop_replans_until_the_lead_decides_and_only_reuses_bounded_reports(self):
        models = {"codex": "gpt-test", "agy": "gemini-test", "claude": "sonnet"}
        self.responses["codex"] = []
        for n in range(1, 13):
            self.responses["codex"].extend([
                json.dumps({"agy": f"修改{n}", "claude": f"核验{n}"}),
                f"验收记录-{n}，下次检查键盘\nLOOP: " + ("continue" if n < 12 else "done"),
            ])
        self.responses["agy"] = ["最初报告" + "a" * 40000 + "尾部结论"]
        self.responses["claude"] = ["成员无权停止\nLOOP: done"]
        tid = self.create(loop=True, mode="plan", criteria=" 键盘可操作 ",
                          steps=[dict(s, model=models[s["agent"]]) for s in ROSTER])
        task = self.wait(tid)
        self.assertEqual((task["round"], len(self.calls)), (12, 48))
        self.assertEqual([r["round"] for r in task["rounds"]], list(range(1, 12)))
        self.assertEqual(task["steps"][-1]["output"], "验收记录-12，下次检查键盘")
        self.assertEqual(task["steps"][-1]["decision"], "done")
        self.assertEqual(task["rounds"][0]["steps"][1]["role"], "修改1")
        self.assertEqual(task["steps"][1]["role"], "修改12")
        self.assertEqual(task["rounds"][0]["steps"][-1]["decision"], "continue")
        self.assertIn("最初报告", self.calls[4].prompt)
        self.assertIn("尾部结论", self.calls[4].prompt)
        self.assertNotIn("最初报告", self.calls[8].prompt)
        for i, call in enumerate(self.calls):
            self.assertEqual((call.session, call.mode, call.model), ("", "plan", models[call.agent]))
            self.assertIn("键盘可操作", call.prompt)
            self.assertIn(f"第 {i // 4 + 1} 轮", call.prompt)
            if i >= 4:
                self.assertIn(f"验收记录-{i // 4}，", call.prompt)
                self.assertLess(len(call.prompt), 10000)
        state = self.desk.state()
        self.assertTrue(state["loop_supported"])
        row = state["tasks"][0]
        self.assertTrue(row["loop"])
        self.assertEqual(row["round"], 12)
        self.assertNotIn("rounds", row)
        self.assertNotIn("last_reports", task)
        self.assertNotIn("最初报告", (self.data / f"{tid}.json").read_text("utf-8"))
        self.assertEqual(self.desk.get(tid, after_round=10)["rounds"], task["rounds"][-1:])
        self.assertFalse(self.desk.get(tid, after_round=11)["rounds"])
        self.desk.close()
        self.start_desk()
        self.assertEqual(self.desk.get(tid), task)
        self.desk.round_file(tid, 2).unlink()
        self.assertIn("error", self.desk.get(tid)["rounds"][1])
        self.desk.action(tid, "delete", {})
        self.assertEqual(list(self.data.glob(tid + ".*")), [])

    def test_loop_opt_in_and_criteria_are_validated_before_any_invocation(self):
        for options in (
            dict(loop="true"), dict(loop=1), dict(loop=True, flow="relay"),
            dict(loop=True, flow="single", steps=ROSTER[:1]), dict(loop=True, flow="parallel"),
            dict(criteria="未开启"), dict(loop=True, criteria="a" * 1001), dict(loop=True, criteria=[]),
        ):
            with self.subTest(options=options), self.assertRaises(ValueError):
                self.create(**options)
        self.assertFalse(self.calls)
        self.responses["codex"][1] = "普通报告\nLOOP: continue"
        single_round = self.wait(self.create())
        self.assertNotIn("round", single_round)
        self.assertEqual(single_round["steps"][-1]["output"], "普通报告\nLOOP: continue")
        self.assertEqual(len(self.calls), 4)

    def test_loop_stops_on_an_explicit_blocker_or_early_completion(self):
        for decision, expected in (("blocked", "blocked"), ("done", "succeeded")):
            self.responses["claude"] = ['{"agy":"验证"}', f"统筹报告\r\nLOOP： {decision.upper()}\r\n"]
            task = self.wait(self.create(loop=True, steps=[ROSTER[2], ROSTER[1]]), expected)
            self.assertEqual(task["round"], 1)
            self.assertEqual(task["rounds"], [])
            self.assertEqual(task["steps"][-1]["output"], "统筹报告")
            self.assertEqual(task["steps"][-1]["decision"], decision)
            self.assertTrue(task["finished"])
        self.assertEqual(len(self.calls), 6)

    def test_loop_requires_unambiguous_review_and_can_retry_only_the_summary(self):
        for answer in ("未说明结论", "LOOP: continue", "报告\nLOOP: done\nLOOP: continue",
                       "报告\r\n LOOP: done\r\nLOOP: continue",
                       "报告\nLOOP: continue\n附注", "报告\nLOOP: not-a-decision"):
            with self.subTest(answer=answer), self.assertRaises(RuntimeError):
                desk.loop_verdict(answer)
        dispatch = self.responses["codex"][0]
        self.responses["codex"] = [
            dispatch, "第一次汇总", "需再核验\nLOOP: continue", dispatch, "已核验\nLOOP: done"
        ]
        tid = self.create(loop=True)
        failed = self.wait(tid, "failed")
        self.assertIn("循环结论", failed["steps"][-1]["error"])
        self.assertEqual(len(self.calls), 4)
        self.desk.action(tid, "retry", {"models": {"codex": "other-model"}})
        done = self.wait(tid)
        self.assertEqual(done["rounds"][0]["steps"][-1]["previous"][0]["output"], "第一次汇总")
        self.assertEqual([c.model for c in self.calls[4:] if c.agent == "codex"], ["other-model"] * 3)
        self.assertEqual(len(self.calls), 9)

    def test_loop_waits_for_fresh_approval_each_round_even_across_restart(self):
        dispatch = self.responses["codex"][0]
        self.responses["codex"] = [dispatch, "需要复查\nLOOP: continue", dispatch, "已复查\nLOOP: done"]
        tid = self.create(loop=True, review=True)
        self.wait(tid, "waiting")
        self.desk.action(tid, "continue", {"round": 1, "roles": ["第一轮甲", "第一轮乙"]})
        waiting = self.wait(tid, "waiting")
        self.assertNotIn("approved", waiting)
        self.assertEqual(waiting["round"], 2)
        self.assertEqual(waiting["rounds"][0]["steps"][1]["role"], "第一轮甲")
        self.desk.close()
        self.start_desk()
        for stale in ({}, {"round": 1}, {"round": 2.0}):
            with self.assertRaises(ValueError):
                self.desk.action(tid, "continue", stale)
        self.assertEqual(len(self.calls), 5)
        self.desk.action(tid, "continue", {"round": 2, "roles": ["第二轮甲", "第二轮乙"]})
        task = self.wait(tid)
        self.assertIn("第二轮甲", task["steps"][0]["output"])
        self.assertIn("需要复查", self.calls[-1].prompt)

    def test_loop_manual_stop_wins_against_late_continue_and_preserves_history(self):
        entered = threading.Event()

        def late_answer(stop):
            entered.set()
            stop.wait(3)
            return "仍需推进\nLOOP: continue"

        dispatch = self.responses["codex"][0]
        self.responses["codex"] = [dispatch, "继续验证\nLOOP: continue", dispatch, late_answer]
        tid = self.create(loop=True)
        self.assertTrue(entered.wait(3))
        self.desk.action(tid, "stop", {})
        stopped = self.wait(tid, "cancelled")
        self.assertEqual(len(self.calls), 8)
        self.assertEqual(stopped["round"], 2)
        self.assertEqual(stopped["rounds"][0]["steps"][-1]["output"], "继续验证")
        self.assertNotIn("decision", stopped["steps"][-1])

    def test_loop_lead_can_reassign_after_worker_failure(self):
        dispatch = self.responses["codex"][0]
        self.responses["codex"] = [dispatch, "改由同伴核验\nLOOP: continue", dispatch, "已补齐\nLOOP: done"]
        self.responses["agy"] = [RuntimeError("成员调用中断"), "独立检查"]
        task = self.wait(self.create(loop=True))
        self.assertEqual(task["rounds"][0]["steps"][1]["status"], "failed")
        self.assertIn("成员调用中断", self.calls[3].prompt)
        self.assertIn("成员调用中断", self.calls[4].prompt)
        self.assertIn("改由同伴核验", self.calls[4].prompt)
        self.assertEqual(task["steps"][1]["output"], "独立检查")

    def test_two_agent_team_uses_the_selected_manager(self):
        self.responses["claude"] = ['{"agy":"独立校验"}', "最终报告"]
        task = self.wait(self.create(steps=[ROSTER[2], ROSTER[1]]))
        self.assertEqual([c.agent for c in self.calls], ["claude", "agy", "claude"])
        self.assertIn("独立校验", self.calls[1].prompt)
        self.assertIn("agy-report", self.calls[2].prompt)
        self.assertEqual(task["steps"][-1]["output"], "最终报告")

    def test_direct_parallel_runs_without_a_dispatch_or_summary(self):
        self.responses["codex"] = ["独立意见"]
        task = self.wait(self.create(flow="parallel"))
        self.assertEqual(Counter(c.agent for c in self.calls), {"codex": 1, "claude": 1, "agy": 1})
        self.assertTrue(all(c.mode == "edit" and "-report" not in c.prompt for c in self.calls))
        self.assertTrue(all(s["phase"] == "direct" for s in task["steps"]))

    def test_explicit_plan_applies_to_every_step_of_each_flow(self):
        for flow, count in (("team", 4), ("relay", 3), ("parallel", 3), ("single", 1)):
            with self.subTest(flow=flow):
                self.calls.clear()
                steps = ROSTER[1:2] if flow == "single" else ROSTER
                task = self.wait(self.create(flow=flow, steps=steps, mode="plan"))
                self.assertEqual(task["mode"], "plan")
                self.assertEqual([s["mode"] for s in task["steps"]], ["plan"] * count)
                self.assertEqual([c.mode for c in self.calls], ["plan"] * count)

    def test_review_survives_restart_and_roles_are_editable(self):
        tid = self.create(review=True)
        self.wait(tid, "waiting")
        self.desk.close()
        self.start_desk()
        self.wait(tid, "waiting")
        for roles in (["one"], ["one", " "]):
            with self.assertRaises(ValueError):
                self.desk.action(tid, "continue", {"roles": roles})
        self.assertEqual(len(self.calls), 1)
        self.desk.action(tid, "continue", {"roles": ["新甲", "新乙"]})
        task = self.wait(tid)
        self.assertIn("新甲", task["steps"][0]["output"])
        workers = {c.agent: c.prompt for c in self.calls[1:-1]}
        self.assertIn("新甲", workers["agy"])
        self.assertIn("新乙", workers["claude"])

    def test_retry_reuses_success_and_recomputes_summary(self):
        self.responses["agy"] = [RuntimeError("临时错误"), "补充报告"]
        self.responses["codex"].append("修订汇总")
        tid = self.create()
        failed = self.wait(tid, "failed")
        self.assertEqual(failed["steps"][1]["error"], "临时错误")
        self.assertEqual(failed["steps"][1]["status"], "failed")
        self.assertEqual(failed["steps"][-1]["status"], "succeeded")
        self.assertEqual(Counter(c.agent for c in self.calls), {"codex": 2, "claude": 1, "agy": 1})
        self.assertEqual((self.calls[-1].agent, self.calls[-1].mode), ("codex", "edit"))
        self.assertFalse(any(c.text_only for c in self.calls))
        self.assertIn("takeover", [a["code"] for a in failed["alerts"]])
        self.assertIn("补做", self.calls[-1].prompt)
        self.assertIn("临时错误", self.calls[-1].prompt)
        self.desk.action(tid, "retry", {})
        recovered = self.wait(tid)
        self.assertEqual(Counter(c.agent for c in self.calls), {"codex": 3, "claude": 1, "agy": 2})
        self.assertIn("补充报告", self.calls[-1].prompt)
        self.assertNotIn("临时错误", self.calls[-1].prompt)
        self.assertEqual(recovered["steps"][1]["previous"][-1]["error"], "临时错误")
        self.assertEqual(recovered["steps"][-1]["output"], "修订汇总")

    def test_models_survive_review_restart_and_text_fallback(self):
        models = {"codex": "gpt-test", "agy": "gemini-test", "claude": "sonnet"}
        self.responses["agy"] = [desk.runner.ToolDenied(), "文字补充"]
        steps = [dict(member, model=models[member["agent"]]) for member in ROSTER]
        tid = self.create(steps=steps, mode="plan", review=True)
        self.wait(tid, "waiting")
        self.desk.close()
        self.start_desk()
        self.desk.action(tid, "continue", {})
        done = self.wait(tid)
        for record in (done, self.desk.state()["tasks"][0]):
            self.assertEqual([s["model"] for s in record["steps"]], [*models.values(), "gpt-test"])
        self.assertEqual(len(self.calls), 5)
        self.assertTrue(any(c.text_only and c.agent == "agy" for c in self.calls))
        for call in self.calls:
            self.assertEqual(call.model, models[call.agent])

    def test_retry_model_overrides_are_atomic_and_only_change_rerun_steps(self):
        self.responses["agy"] = [RuntimeError("失败"), RuntimeError("失败"), "补充"]
        tid = self.create(steps=[dict(member, model="original") for member in ROSTER])
        failed = self.wait(tid, "failed")
        for invalid in (None, [], {"unknown": "x"}, {"agy": "new", "codex": "--flag"}):
            with self.assertRaises(ValueError):
                self.desk.action(tid, "retry", {"index": 1, "models": invalid})
            self.assertEqual(self.desk.get(tid), failed)
        models = {"agy": "new", "claude": "ignored", "codex": ""}
        self.desk.action(tid, "retry", {"index": 1, "models": models})
        again = self.wait(tid, "failed")
        self.assertEqual(again["steps"][0], failed["steps"][0])
        self.assertEqual(again["steps"][2], failed["steps"][2])
        for i in (1, 3):
            self.assertEqual(again["steps"][i]["previous"][0]["model"], "original")
        self.desk.action(tid, "retry", {})
        done = self.wait(tid)
        self.assertEqual([c.model for c in self.calls[-4:]], ["new", "", "new", ""])
        self.assertEqual(done["steps"][1]["previous"][-1]["model"], "new")

    def test_pre_model_task_retries_with_cli_default(self):
        self.responses["claude"] = [RuntimeError("失败")]
        tid = self.direct()
        failed = self.wait(tid, "failed")
        self.desk.close()
        failed["steps"][0].pop("model")
        (self.data / f"{tid}.json").write_text(json.dumps(failed), encoding="utf-8")
        self.start_desk()
        self.assertEqual(self.desk.state()["tasks"][0]["steps"][0]["model"], "")
        self.desk.action(tid, "retry", {})
        step = self.wait(tid)["steps"][0]
        self.assertEqual((self.calls[-1].model, step["model"], step["previous"][0]["model"]), ("", "", ""))

    def test_targeted_retry_after_shutdown_keeps_unfinished_peers_retryable(self):
        self.responses["agy"] = [RuntimeError("成员失败"), "重试成功"]
        self.responses["codex"].extend(["部分汇总", "最终汇总"])
        tid = self.create(review=True)
        self.wait(tid, "waiting")
        self.desk.action(tid, "continue", {})
        task = self.wait(tid, "failed")
        self.desk.close()

        # Simulate a shutdown with one failed worker and its peer still running.
        task.update(status="running", finished=None)
        task["steps"][2].update(status="running", output="", finished=None)
        task["steps"][-1].update(status="queued", output="", finished=None, events=[])
        (self.data / f"{tid}.json").write_text(json.dumps(task), encoding="utf-8")
        self.start_desk()
        self.calls.clear()
        self.desk.action(tid, "retry", {"index": 1})
        partial = self.wait(tid, "failed")
        self.assertEqual([c.agent for c in self.calls], ["agy", "codex"])
        self.assertEqual(partial["steps"][2]["status"], "cancelled")
        self.assertIn("接手", self.calls[-1].prompt)
        self.assertTrue(self.desk.state()["tasks"][0]["steps"][1]["retried"])

        self.calls.clear()
        self.desk.action(tid, "retry", {})
        done = self.wait(tid)
        self.assertEqual([c.agent for c in self.calls], ["claude", "codex"])
        self.assertEqual(done["steps"][-1]["previous"][-1]["output"], "部分汇总")
        self.assertEqual(done["steps"][-1]["output"], "最终汇总")
        self.desk.close()
        self.start_desk()
        self.assertEqual(self.desk.get(tid), done)

    def test_retry_after_cancelled_review_waits_for_approval(self):
        tid = self.create(review=True)
        self.wait(tid, "waiting")
        self.desk.action(tid, "stop", {})
        self.wait(tid, "cancelled")
        self.desk.action(tid, "retry", {})
        self.wait(tid, "waiting")
        self.assertEqual(len(self.calls), 1)
        self.desk.action(tid, "continue", {})
        self.wait(tid)

    def test_stop_running_team_and_retry(self):
        started = threading.Event()

        def hold(stop):
            started.set()
            stop.wait(3)
            raise RuntimeError("已停止")

        self.responses["codex"].insert(0, hold)
        tid = self.create()
        self.assertTrue(started.wait(2))
        self.desk.action(tid, "stop", {})
        task = self.wait(tid, "cancelled")
        self.assertTrue(all(s["status"] == "cancelled" for s in task["steps"]))
        self.assertEqual(len(self.calls), 1)
        self.desk.action(tid, "retry", {})
        self.wait(tid)
        self.assertEqual(self.calls[1].session, "")

    def test_interrupted_run_is_not_automatically_replayed(self):
        tid = self.direct()
        task = self.wait(tid)
        self.desk.close()
        task["status"] = task["steps"][0]["status"] = "running"
        file = self.data / f"{tid}.json"
        file.write_text(json.dumps(task))
        self.start_desk()
        recovered = self.wait(tid, "failed")
        self.assertEqual(recovered["steps"][0]["status"], "cancelled")
        self.assertEqual(json.loads(file.read_text())["status"], "failed")
        self.assertEqual(len(self.calls), 1)

    def test_channel_and_workspace_boundaries(self):
        tid = self.direct(channel="@claude", prompt="上轮专属内容")
        self.wait(tid)
        self.assertEqual(self.calls[-1].mode, "edit")
        for options in (
            {"channel": "@agy"},
            {"channel": "团队协作", "parent": tid},
            {"channel": "@claude", "parent": tid, "cwd": str(self.cwd.parent)},
        ):
            with self.assertRaises(ValueError):
                self.direct(**options)
        self.wait(self.direct(channel="@claude", parent=tid))
        self.assertIn("上轮专属内容", self.calls[-1].prompt)
        self.assertEqual(self.calls[-1].session, SESSION)
        self.wait(self.direct(channel="@claude", parent=tid, mode="plan"))
        self.assertEqual(self.calls[-1].mode, "plan")
        self.assertEqual(self.calls[-1].session, "")
        self.wait(self.direct(agent="agy", channel="@agy"))
        self.assertNotIn("上轮专属内容", self.calls[-1].prompt)
        self.assertEqual(self.calls[-1].session, "")

    def test_follow_forwards_only_selected_result(self):
        tid = self.create()
        self.wait(tid)
        child = self.desk.action(tid, "follow", {"index": 1, "agent": "claude", "question": "再核对"})
        self.wait(child["id"])
        self.assertEqual(child["parent"], tid)
        self.assertEqual(child["channel"], "@claude")
        call = self.calls[-1]
        self.assertEqual(call.mode, "edit")
        self.assertEqual((call.agent, call.session), ("claude", ""))
        self.assertIn("再核对", call.prompt)
        self.assertIn("agy-report", call.prompt)
        self.assertNotIn("claude-report", call.prompt)

    def test_follow_resumes_only_with_matching_role_and_mode(self):
        tid = self.direct(mode="edit", channel="@claude")
        self.wait(tid)
        args = {"index": 0, "question": "再核对"}
        with self.assertRaises(ValueError):
            self.desk.action(tid, "follow", dict(args, agent=None))
        for mode, expected in [("plan", ""), ("edit", SESSION)]:
            child = self.desk.action(tid, "follow", dict(args, mode=mode))
            self.wait(child["id"])
            self.assertEqual(self.calls[-1].mode, mode)
            self.assertEqual(self.calls[-1].session, expected)

    def test_model_changes_keep_text_but_start_fresh_cli_sessions(self):
        with self.assertRaises(ValueError):
            self.direct(model=["sonnet"])
        tid = self.direct(channel="@claude", model="sonnet")
        self.wait(tid)
        for model, session in (("sonnet", SESSION), ("opus", ""), ("", "")):
            self.wait(self.direct(channel="@claude", model=model, parent=tid))
            call = self.calls[-1]
            self.assertEqual((call.model, call.session), (model, session))
            self.assertIn("claude-report", call.prompt)
        for options, model, session in (
            ({}, "sonnet", SESSION),
            ({"model": "opus"}, "opus", ""),
            ({"model": ""}, "", ""),
            ({"agent": "agy"}, "", ""),
            ({"agent": "agy", "model": "gemini-test"}, "gemini-test", ""),
        ):
            child = self.desk.action(tid, "follow", dict(options, index=0, question="补充"))
            self.wait(child["id"])
            call = self.calls[-1]
            self.assertEqual((call.model, call.session), (model, session))
            self.assertIn("claude-report", call.prompt)

    def test_prevent_edit_conflicts_between_tasks_in_overlapping_projects(self):
        with self.assertRaises(ValueError):
            self.create(steps=[ROSTER[0], ROSTER[1], ROSTER[1]])
        nested = self.cwd / "nested"
        nested.mkdir()
        sibling = self.cwd.parent / "sibling"
        sibling.mkdir()
        alias = self.cwd.parent / "alias"
        paths = [self.cwd, nested, self.cwd.parent]
        try:
            alias.symlink_to(nested, target_is_directory=True)
            paths.append(alias)
        except OSError as error:
            if getattr(error, "winerror", None) != 1314:  # Windows without symlink privileges
                raise
        self.responses["agy"] = [lambda stop: stop.wait(3) and "停止"]
        tid = self.direct(agent="agy", mode="edit")
        try:
            for path in paths:
                for mode in ("plan", "edit"):
                    with self.assertRaises(ValueError):
                        self.direct(cwd=str(path), mode=mode)
            self.wait(self.direct(cwd=str(sibling), mode="edit"))
        finally:
            self.desk.action(tid, "stop", {})
        self.wait(tid, "cancelled")

    def test_reviewed_relay_passes_output_to_next_step(self):
        tid = self.create(flow="relay", steps=ROSTER[1:], review=True)
        self.wait(tid, "waiting")
        self.assertEqual(len(self.calls), 1)
        self.desk.action(tid, "stop", {})
        self.wait(tid, "cancelled")
        self.desk.action(tid, "retry", {})
        self.wait(tid, "waiting")
        self.assertEqual(len(self.calls), 1)
        self.desk.action(tid, "continue", {"role": "复核前文"})
        self.wait(tid)
        self.assertEqual([c.mode for c in self.calls], ["edit", "edit"])
        self.assertIn("复核前文", self.calls[-1].prompt)
        self.assertIn("agy-report", self.calls[-1].prompt)


if __name__ == "__main__":
    unittest.main()
