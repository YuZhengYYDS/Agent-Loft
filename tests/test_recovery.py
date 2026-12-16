"""Exercise timing, cancellation and recovery without running any real model."""

from pathlib import Path
import sys
import tempfile
import threading
import time
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import desk


class RecoveryTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        for mock in [
            patch.object(desk, "discover", lambda k: "/fake/" + k),
            patch.object(desk.runner, "run", self.run_agent),
        ]:
            mock.start()
            self.addCleanup(mock.stop)
        self.desk = desk.Desk(Path(tmp.name) / "data", check=False)
        self.addCleanup(self.desk.close)
        self.workspace = tmp.name
        self.calls = []
        self.arrived = threading.Event()
        self.resume = threading.Event()
        self.addCleanup(self.resume.set)
        self.fail_again = False

    def run_agent(
        self,
        agent,
        executable,
        cwd,
        prompt,
        mode,
        session,
        emit,
        stop,
        *,
        dispatch=False,
        text_only=False,
        model="",
    ):
        self.calls.append((agent, mode, text_only))
        if dispatch:
            return '{"claude":"实现 UI","agy":"排查任务流"}'
        if agent == "agy":
            if not text_only:
                emit("session", "00000000-0000-0000-0000-000000000001")
                raise desk.runner.ToolDenied()
            self.assertEqual((mode, session), ("plan", ""))
            self.assertIn("禁止调用工具", prompt)
            self.arrived.set()
            self.resume.wait(3)
            if self.fail_again:
                raise RuntimeError("重试失败")
            return "补充分析"
        if agent == "codex":
            self.assertIn("接手", prompt)
            self.assertIn("已有交付", prompt)
            return "统筹已复核"
        return "已有交付"

    def create(self):
        job = self.desk.create(
            dict(cwd=self.workspace, prompt="优化协作", mode="plan", steps=[dict(agent=a) for a in desk.NAMES])
        )
        self.assertTrue(self.arrived.wait(2))
        return job["id"]

    def finish(self, tid):
        self.resume.set()
        for _ in range(120):
            t = self.desk.get(tid)
            if t["status"] not in desk.ACTIVE:
                return t
            time.sleep(0.01)
        self.fail("未结束")

    def test_denial_visible_before_retry_finishes(self):
        rev = self.desk.watch(-1, 0)
        tid = self.create()
        self.assertGreater(self.desk.watch(rev, 0.02), rev)
        row = self.desk.state()["tasks"][0]
        self.assertEqual(row["alerts"][0]["code"], "agy_bash_denied")
        self.assertEqual(row["status"], "running")
        job = self.finish(tid)
        self.assertEqual(job["status"], "succeeded")
        self.assertTrue(job["steps"][1]["text_retry"])
        self.assertEqual(job["steps"][1]["output"], "补充分析")
        self.assertEqual(job["steps"][2]["output"], "已有交付")
        self.assertEqual(job["alerts"][-1]["code"], "takeover")
        self.assertEqual(self.calls.count(("agy", "plan", True)), 1)
        self.assertEqual(self.calls.count(("claude", "plan", False)), 1)

    def test_automatic_retry_only_once(self):
        self.fail_again = True
        job = self.finish(self.create())
        self.assertEqual(job["status"], "failed")
        self.assertEqual(job["steps"][-1]["output"], "统筹已复核")
        self.assertEqual(len(self.calls), 5)
        member = job["steps"][1]
        # Both the original refusal and the retry outcome stay visible.
        self.assertIn("Bash", member["error"])
        self.assertIn("纯文本重试也未完成", member["error"])
        self.assertIn("重试失败", member["error"])
        self.assertTrue(member["denial"])
        self.assertEqual(
            [a["code"] for a in job["alerts"]], ["agy_bash_denied", "failed", "takeover"]
        )

    def test_cancel_no_takeover(self):
        tid = self.create()
        self.desk.action(tid, "stop", {})
        self.assertEqual(self.finish(tid)["status"], "cancelled")
        self.assertEqual(self.calls.count(("codex", "plan", False)), 1)

    def test_revisions_stop_at_rest(self):
        rev = self.desk.watch(-1, 0)
        self.assertEqual(rev, self.desk.watch(rev, 0.005))
        self.desk.close()
        self.assertGreater(self.desk.watch(rev, 0), rev)


class FallbackScopeTests(unittest.TestCase):
    """Which steps may fall back to text, and what material the fallback receives."""

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        for mock in [
            patch.object(desk, "discover", lambda k: "/fake/" + k),
            patch.object(desk.runner, "run", self.run_agent),
        ]:
            mock.start()
            self.addCleanup(mock.stop)
        self.desk = desk.Desk(Path(tmp.name) / "data", check=False)
        self.addCleanup(self.desk.close)
        self.workspace = tmp.name
        self.calls = []
        self.plan = {}

    def run_agent(
        self, agent, executable, cwd, prompt, mode, session, emit, stop, *,
        dispatch=False, text_only=False, model="",
    ):
        self.calls.append(dict(agent=agent, prompt=prompt, mode=mode, session=session,
                               dispatch=dispatch, text_only=text_only))
        queue = self.plan.get(agent)
        reply = queue.pop(0) if queue else agent + "-report"
        if callable(reply):
            reply = reply(emit)
        if isinstance(reply, BaseException):
            raise reply
        return reply

    @staticmethod
    def progress_then(error, text="已看过目录结构"):
        def act(emit):
            emit("message", text)
            return error

        return act

    def start(self, steps, **params):
        data = dict(cwd=self.workspace, prompt="优化协作", steps=[dict(agent=a) for a in steps])
        data.update(params)
        tid = self.desk.create(data)["id"]
        for _ in range(400):
            job = self.desk.get(tid)
            if job["status"] not in desk.ACTIVE:
                return job
            time.sleep(0.01)
        self.fail("未结束")

    def test_relay_retry_keeps_upstream_and_partial_progress(self):
        self.plan = {
            "codex": ["上游方案X"],
            "agy": [self.progress_then(desk.runner.ToolDenied()), "文字补充"],
        }
        job = self.start(["codex", "agy"], flow="relay", mode="plan")
        self.assertEqual(job["status"], "succeeded")
        retry = self.calls[-1]
        self.assertEqual(
            (retry["agent"], retry["mode"], retry["session"], retry["text_only"]),
            ("agy", "plan", "", True),
        )
        self.assertIn("禁止调用工具", retry["prompt"])
        self.assertIn("上游方案X", retry["prompt"])
        self.assertIn("已看过目录结构", retry["prompt"])
        self.assertNotIn("优先使用内置文件工具", retry["prompt"])
        self.assertNotIn("你可以在所选项目内编辑文件", retry["prompt"])
        step = job["steps"][1]
        self.assertTrue(step["text_retry"])
        self.assertEqual(step["output"], "文字补充")
        # The first attempt's progress remains in the step history.
        self.assertEqual(
            [e["kind"] for e in step["events"]], ["message", "warning"]
        )
        self.assertEqual(job["alerts"][0]["code"], "agy_bash_denied")

    def test_antigravity_assignment_avoids_unnecessary_permission_requests(self):
        self.plan = {"codex": ['{"agy":"核对版本","claude":"核对文档"}', "汇总"]}
        job = self.start(["codex", "agy", "claude"], mode="edit")
        self.assertEqual(job["status"], "succeeded")
        self.assertIn("范围明确", self.calls[0]["prompt"])
        worker = next(c for c in self.calls if c["agent"] == "agy")
        self.assertEqual(worker["mode"], "edit")
        self.assertIn("不要读取 .git", worker["prompt"])
        self.assertIn("不要执行 ls", worker["prompt"])
        self.assertIn("不要反复猜测路径", worker["prompt"])
        self.assertIn("尚未确认", worker["prompt"])
        self.assertNotIn("不要读取 .git", self.calls[-1]["prompt"])

    def test_dispatch_falls_back_to_text(self):
        self.plan = {"agy": [desk.runner.ToolDenied(), '{"claude":"甲","codex":"乙"}', "汇总"]}
        job = self.start(["agy", "claude", "codex"])
        self.assertEqual(job["status"], "succeeded")
        retry = self.calls[1]
        self.assertTrue(retry["text_only"] and retry["dispatch"])
        self.assertIn("成员名单", retry["prompt"])
        self.assertEqual([s["role"] for s in job["steps"][1:-1]], ["甲", "乙"])
        self.assertTrue(job["steps"][0]["text_retry"])

    def test_edit_summary_is_never_replaced_by_text(self):
        self.plan = {"agy": ['{"claude":"甲","codex":"乙"}', desk.runner.ToolDenied()]}
        job = self.start(["agy", "claude", "codex"])
        self.assertEqual(job["status"], "failed")
        self.assertEqual(job["steps"][-1]["status"], "failed")
        self.assertFalse(any(c["text_only"] for c in self.calls))
        # Member results survive the failed summary.
        self.assertEqual(job["steps"][1]["output"], "claude-report")
        self.assertEqual(job["steps"][2]["output"], "codex-report")

    def test_edit_denial_does_not_turn_suggestions_into_success(self):
        for flow in ("single", "team", "parallel", "relay"):
            with self.subTest(flow=flow):
                self.calls.clear()
                self.plan = {
                    "codex": ['{"agy":"修改文件","claude":"验证"}', "阶段汇总"],
                    "agy": [desk.runner.ToolDenied("agy", "write_to_file")],
                }
                agents = ["agy"] if flow == "single" else ["codex", "agy", "claude"]
                job = self.start(agents, flow=flow, mode="edit")
                self.assertEqual(job["status"], "failed")
                self.assertFalse(any(c["text_only"] for c in self.calls))
                self.assertEqual(job["alerts"][0]["code"], "agy_tool_denied")
                member = next(s for s in job["steps"] if s["agent"] == "agy")
                self.assertEqual(member["status"], "failed")
                self.assertIn("写入文件", member["denial"])
                if flow == "team":
                    self.assertIn("接手", self.calls[-1]["prompt"])
                    self.assertIn("不得重做受限操作", self.calls[-1]["prompt"])
                    self.assertEqual(job["steps"][2]["output"], "claude-report")

    def test_targeted_retry_only_runs_selected_worker_and_new_summary(self):
        self.plan = {
            "codex": ['{"agy":"甲","claude":"乙"}', "初次汇总", "修订汇总"],
            "agy": [self.progress_then(desk.runner.ToolDenied()), "补全甲"],
            "claude": [RuntimeError("乙失败")],
        }
        before = self.start(["codex", "agy", "claude"])
        tid = before["id"]
        for invalid in (True, None, 0, -1, 3, 9, "1"):
            with self.assertRaises(ValueError):
                self.desk.action(tid, "retry", {"index": invalid})
        self.calls.clear()
        self.desk.action(tid, "retry", {"index": 1})
        for _ in range(200):
            job = self.desk.get(tid)
            if job["status"] not in desk.ACTIVE:
                break
            time.sleep(0.01)
        self.assertEqual([c["agent"] for c in self.calls], ["agy", "codex"])
        self.assertIn("不得重做受限操作", self.calls[0]["prompt"])
        self.assertIn("已看过目录结构", self.calls[0]["prompt"])
        self.assertEqual(job["status"], "failed")
        self.assertEqual(job["steps"][2], before["steps"][2])
        self.assertEqual(job["steps"][1]["previous"][0]["events"], before["steps"][1]["events"])
        self.assertEqual(job["steps"][-1]["previous"][0]["output"], "初次汇总")
        self.assertEqual(job["steps"][-1]["output"], "修订汇总")
        self.assertIn("补全甲", self.calls[-1]["prompt"])
        self.assertIn("乙失败", self.calls[-1]["prompt"])
        with self.assertRaises(ValueError):
            self.desk.action(tid, "retry", {"index": 1})

    def test_plan_summary_falls_back_to_text(self):
        self.plan = {"agy": ['{"claude":"甲","codex":"乙"}', desk.runner.ToolDenied(), "文字汇总"]}
        job = self.start(["agy", "claude", "codex"], mode="plan")
        self.assertEqual(job["status"], "succeeded")
        retry = self.calls[-1]
        self.assertTrue(retry["text_only"])
        self.assertIn("claude-report", retry["prompt"])
        self.assertIn("codex-report", retry["prompt"])
        self.assertEqual(job["steps"][-1]["output"], "文字汇总")

    def test_ordinary_failure_no_text_retry_and_summary_sees_progress(self):
        self.plan = {
            "codex": ['{"claude":"甲","agy":"乙"}', "汇总"],
            "agy": [self.progress_then(RuntimeError("网络中断"), "已完成一半")],
        }
        job = self.start(["codex", "claude", "agy"])
        self.assertEqual(job["status"], "failed")
        self.assertFalse(any(c["text_only"] for c in self.calls))
        summary = self.calls[-1]["prompt"]
        self.assertIn("网络中断", summary)
        self.assertIn("已完成一半", summary)
        self.assertIn("接手", summary)
        self.assertEqual(job["steps"][1]["output"], "claude-report")
        self.assertEqual(job["alerts"][0]["code"], "failed")


if __name__ == "__main__":
    unittest.main()
