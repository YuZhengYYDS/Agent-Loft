"""Persistence batching, queued cancellation and cached probes. No real model runs."""

from http.client import HTTPResponse
import io
import json
from pathlib import Path
import sys
import tempfile
import threading
import time
from types import SimpleNamespace
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import desk
import server

SESSION = "00000000-0000-0000-0000-0000000000aa"


class PerformanceTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.data = Path(tmp.name) / "data"
        self.workspace = tmp.name
        self.behaviour = lambda emit, stop: "完成"
        self.calls = []
        self.models = []
        for mock in (
            patch.object(desk, "discover", lambda k: "/fake/" + k),
            patch.object(desk.runner, "run", self.run_agent),
        ):
            mock.start()
            self.addCleanup(mock.stop)
        self.desk = desk.Desk(self.data, check=False)
        self.addCleanup(self.desk.close)
        self.writes = []
        original = self.desk.write

        def counting(tid, version, text):
            self.writes.append(tid)
            return original(tid, version, text)

        self.desk.write = counting

    def run_agent(
        self, agent, executable, cwd, prompt, mode, session, emit, stop, *,
        text_only=False, dispatch=False, model="",
    ):
        self.models.append(model)
        self.calls.append(prompt)
        return self.behaviour(emit, stop)

    def start(self, prompt="任务"):
        return self.desk.create(
            dict(cwd=self.workspace, prompt=prompt, mode="plan", flow="single", steps=[dict(agent="claude")])
        )["id"]

    def wait(self, tid, timeout=4):
        deadline = time.monotonic() + timeout
        while time.monotonic() < deadline:
            job = self.desk.get(tid)
            if job["status"] not in desk.ACTIVE:
                return job
            time.sleep(0.005)
        self.fail("未结束")

    def on_disk(self, tid):
        # Opening on Windows can prevent a concurrent atomic replacement.
        with self.desk.io:
            return json.loads((self.data / (tid + ".json")).read_text(encoding="utf-8"))

    def test_event_burst_is_batched_but_every_event_is_signalled(self):
        def burst(emit, stop):
            emit("session", SESSION)
            for i in range(300):
                emit("message", f"进展 {i}")
            return "完成"

        self.behaviour = burst
        before = self.desk.watch(-1, 0)
        tid = self.start()
        job = self.wait(tid)
        self.assertEqual(job["status"], "succeeded")
        # The UI still sees one revision per event.
        self.assertGreaterEqual(self.desk.revision - before, 300)
        # Previously every event rewrote the file: 300+ writes.
        self.assertLess(self.writes.count(tid), 20)
        stored = self.on_disk(tid)
        self.assertEqual(stored["status"], "succeeded")
        self.assertEqual(stored["steps"][0]["session"], SESSION)
        self.assertEqual(stored["steps"][0]["events"][-1]["text"], "进展 299")
        self.assertEqual(len(stored["steps"][0]["events"]), 80)

    def test_progress_reaches_disk_while_step_still_runs(self):
        release = threading.Event()
        self.addCleanup(release.set)

        def slow(emit, stop):
            emit("message", "阶段一")
            release.wait(5)
            return "完成"

        self.behaviour = slow
        tid = self.start()
        deadline = time.monotonic() + desk.FLUSH_DELAY + 2
        while time.monotonic() < deadline:
            events = self.on_disk(tid)["steps"][0]["events"]
            if events:
                break
            time.sleep(0.02)
        self.assertEqual([e["text"] for e in events], ["阶段一"])
        self.assertEqual(self.on_disk(tid)["status"], "running")
        release.set()
        self.assertEqual(self.wait(tid)["status"], "succeeded")

    def test_close_flushes_batched_progress(self):
        tid = self.start()
        self.wait(tid)
        with self.desk.lock:
            job = self.desk.jobs[tid]
            job["steps"][0]["events"].append(dict(time=1, kind="message", text="收尾"))
            self.desk.save(job, durable=False)
        self.desk.close()
        self.assertEqual(self.on_disk(tid)["steps"][0]["events"][-1]["text"], "收尾")

    def test_late_batch_never_resurrects_deleted_task(self):
        tid = self.start()
        self.wait(tid)
        with self.desk.lock:
            self.desk.save(self.desk.jobs[tid], durable=False)
            stale = (tid, self.desk.jobs[tid]["updated"], json.dumps(self.desk.jobs[tid]))
        self.desk.action(tid, "delete", {})
        self.desk.flush()
        self.desk.write(*stale)
        self.assertFalse((self.data / (tid + ".json")).exists())

    def test_stop_queued_task_is_immediate_and_retry_is_not_clobbered(self):
        hold = threading.Event()
        self.addCleanup(hold.set)
        started = threading.Semaphore(0)

        def blocking(emit, stop):
            started.release()
            hold.wait(5)
            return "完成"

        self.behaviour = blocking
        # Fill every worker thread so the next task has to wait in the queue.
        busy = [self.start(f"占用 {i}") for i in range(3)]
        for _ in busy:
            self.assertTrue(started.acquire(timeout=2))
        queued = self.start("排队任务")
        self.assertEqual(self.desk.get(queued)["status"], "queued")
        begin = time.monotonic()
        self.desk.action(queued, "stop", {})
        job = self.desk.get(queued)
        self.assertLess(time.monotonic() - begin, 0.5)
        self.assertEqual(job["status"], "cancelled")
        self.assertEqual(job["steps"][0]["status"], "cancelled")
        self.assertEqual(self.on_disk(queued)["status"], "cancelled")
        # Retrying leaves the stale queued run in the pool. It must not touch the new run.
        self.behaviour = lambda emit, stop: "完成"
        self.desk.action(queued, "retry", {})
        hold.set()
        for tid in busy:
            self.assertEqual(self.wait(tid)["status"], "succeeded")
        job = self.wait(queued)
        self.assertEqual(job["status"], "succeeded")
        self.assertEqual(sum("排队任务" in p for p in self.calls), 1)

    def test_stop_running_task_still_stops_the_runner(self):
        entered = threading.Event()

        def wait_for_stop(emit, stop):
            entered.set()
            stop.wait(5)
            raise RuntimeError("任务已停止。")

        self.behaviour = wait_for_stop
        tid = self.start()
        self.assertTrue(entered.wait(2))
        begin = time.monotonic()
        self.desk.action(tid, "stop", {})
        self.assertEqual(self.wait(tid, 1)["status"], "cancelled")
        self.assertLess(time.monotonic() - begin, 0.5)

    def test_environment_probe_is_cached(self):
        with patch.object(desk, "WINDOWS", True), patch.object(desk, "windows_protocol", return_value=False) as protocol:
            first = self.desk.state()
            self.assertEqual(protocol.call_count, 2)
            protocol.side_effect = AssertionError("不应重复探测")
            with patch.object(desk.Path, "exists", side_effect=AssertionError("不应重复探测")):
                second = self.desk.state()
        self.assertEqual((first["vscode"], first["desktop"]), (second["vscode"], second["desktop"]))

    def test_snapshots_are_independent(self):
        tid = self.start()
        self.wait(tid)
        copy = self.desk.get(tid)
        copy["steps"][0]["output"] = "被改动"
        self.assertEqual(self.desk.get(tid)["steps"][0]["output"], "完成")

    def test_progress_cursor_through_http_handler(self):
        # Exercise request parsing, revision fallback and the actual JSON wire
        # format even on machines where the tests can't bind a TCP port.
        def state(query=""):
            raw = f"GET /api/state{query} HTTP/1.1\r\nHost: 127.0.0.1:47831\r\n\r\n"
            response = io.BytesIO()
            client = SimpleNamespace(
                makefile=lambda *a: io.BytesIO(raw.encode()), sendall=response.write, settimeout=lambda n: None,
            )
            httpd = SimpleNamespace(desk=self.desk, server_port=47831, token="test")
            server.Handler(client, ("127.0.0.1", 1234), httpd)
            wire = HTTPResponse(SimpleNamespace(makefile=lambda *a: io.BytesIO(response.getvalue())))
            wire.begin()
            self.assertEqual(wire.status, 200)
            return json.loads(wire.read())

        release, ready = threading.Event(), threading.Event()
        self.addCleanup(release.set)
        callbacks = []

        def wait_for_events(emit, stop):
            callbacks.append(emit)
            ready.set()
            release.wait(5)
            return "交付"

        self.behaviour = wait_for_events
        self.desk.set_models({"claude": "sonnet"})
        tid = self.start("历史材料" * 2000)
        self.assertTrue(ready.wait(2))
        rev = state()["revision"]
        emit = callbacks[0]
        emit("message", "第一条")
        emit("tool", "第二条")
        change = state(f"?since={rev}")
        self.assertEqual(set(change), {"revision", "token", "progress"})
        self.assertEqual(change["token"], "test")
        self.assertEqual(change["revision"], rev + 2)
        self.assertEqual([e["event"]["text"] for e in change["progress"]], ["第一条", "第二条"])
        self.assertEqual(change["progress"][-1]["updated"], self.desk.get(tid)["updated"])
        self.assertEqual(state(f"?since={rev + 2}")["progress"], [])
        self.assertIn("tasks", state("?since=invalid"))
        self.assertIn("tasks", state(f"?since={rev + 3}"))
        for _ in range(130):
            emit("message", "连续进度")
        self.assertIn("tasks", state(f"?since={rev}"))
        recent = state()["revision"]
        emit("session", SESSION)
        self.assertIn("tasks", state(f"?since={recent}"))
        self.assertEqual(self.on_disk(tid)["steps"][0]["session"], SESSION)
        # A preference change requires a new full snapshot, even during a burst.
        current = state()["revision"]
        emit("message", "即将更新偏好")
        self.desk.set_models({"claude": "opus"})
        emit("message", "最后一条")
        fresh = state(f"?since={current}")
        self.assertEqual(fresh["version"], server.VERSION)
        self.assertEqual(fresh["model_defaults"]["claude"], "opus")
        self.assertEqual(fresh["tasks"][0]["steps"][0]["model"], "sonnet")
        last = state()["revision"]
        release.set()
        self.wait(tid)
        self.assertEqual(state(f"?since={last}")["tasks"][0]["status"], "succeeded")
        self.assertEqual(self.models, ["sonnet"])
        self.assertEqual(self.on_disk(tid)["steps"][0]["model"], "sonnet")

    def test_late_callback_cannot_pollute_retry_with_new_model(self):
        waiting, release = threading.Event(), threading.Event()
        self.addCleanup(release.set)
        callbacks = []

        def runs(emit, stop):
            callbacks.append(emit)
            if len(callbacks) == 1:
                emit("message", "旧模型")
                raise RuntimeError("未交付")
            waiting.set()
            release.wait(5)
            return "重试成功"

        self.behaviour = runs
        self.desk.set_models({"claude": "sonnet"})
        tid = self.start()
        self.assertEqual(self.wait(tid)["status"], "failed")
        self.desk.action(tid, "retry", {"models": {"claude": "opus"}})
        self.assertTrue(waiting.wait(3))
        revision = self.desk.state()["revision"]
        callbacks[0]("message", "失效进度")
        callbacks[0]("session", SESSION)
        callbacks[1]("message", "新模型")
        delta = self.desk.state(revision)
        self.assertEqual([p["event"]["text"] for p in delta["progress"]], ["新模型"])
        release.set()
        step = self.wait(tid)["steps"][0]
        self.assertEqual(self.models, ["sonnet", "opus"])
        self.assertEqual((step["model"], step["session"]), ("opus", ""))
        self.assertEqual(step["previous"][0]["model"], "sonnet")
        self.assertEqual([e["text"] for e in step["events"]], ["新模型"])
        self.assertEqual(self.on_disk(tid)["steps"][0], step)

    def test_restart_drops_interrupted_stop_flag_and_keeps_original_model(self):
        self.desk.set_models({"claude": "opus"})
        tid = self.start()
        job = self.wait(tid)
        self.desk.set_models({"claude": "sonnet"})
        self.desk.close()
        job.update(stopping=True, status="running", finished=None)
        job["steps"][0].update(status="running", output="", finished=None)
        (self.data / (tid + ".json")).write_text(json.dumps(job), encoding="utf-8")
        restored = desk.Desk(self.data, check=False)
        self.addCleanup(restored.close)
        recovered = restored.get(tid)
        self.assertEqual(recovered["status"], "failed")
        self.assertNotIn("stopping", recovered)
        self.assertEqual(recovered["steps"][0]["model"], "opus")
        self.assertEqual(restored.state()["model_defaults"]["claude"], "sonnet")
        self.assertEqual(self.on_disk(tid), recovered)
        self.assertEqual(len(self.calls), 1)

    def test_cancel_drops_late_events_answers_and_retry(self):
        for answer in ("迟到的交付", desk.runner.ToolDenied()):
            with self.subTest(answer=answer):
                arrived, release = threading.Event(), threading.Event()
                self.addCleanup(release.set)

                def late(emit, stop):
                    emit("message", "停止之前")
                    arrived.set()
                    release.wait(5)
                    emit("session", SESSION)
                    emit("message", "停止之后")
                    if isinstance(answer, Exception):
                        raise answer
                    return answer

                self.behaviour = late
                self.calls.clear()
                tid = self.start()
                self.assertTrue(arrived.wait(2))
                self.assertTrue(self.desk.action(tid, "stop", {})["stopping"])
                self.assertTrue(next(t for t in self.desk.state()["tasks"] if t["id"] == tid)["stopping"])
                release.set()
                job = self.wait(tid)
                step = job["steps"][0]
                self.assertEqual((job["status"], step["status"]), ("cancelled", "cancelled"))
                self.assertNotIn("stopping", job)
                self.assertEqual([e["text"] for e in step["events"]], ["停止之前"])
                self.assertFalse(step["output"] or step["session"] or job.get("alerts"))
                self.assertEqual(len(self.calls), 1)
                self.assertEqual(self.on_disk(tid), job)

    def test_cancel_while_preparing_text_retry_does_not_invoke_runner_again(self):
        def denied(emit, stop):
            raise desk.runner.ToolDenied()

        self.behaviour = denied
        original = desk.job_prompt
        preparing, release = threading.Event(), threading.Event()
        self.addCleanup(release.set)

        def prompt(task, index, text_only=False):
            if text_only:
                preparing.set()
                release.wait(5)
            return original(task, index, text_only)

        with patch.object(desk, "job_prompt", prompt):
            tid = self.start()
            self.assertTrue(preparing.wait(2))
            with self.assertRaises(ValueError):
                self.desk.action(tid, "retry", {})
            self.desk.action(tid, "stop", {})
            release.set()
            job = self.wait(tid)
            self.assertEqual(job["status"], "cancelled")
            self.assertEqual(len(self.calls), 1)
            self.assertTrue(job["alerts"][0]["quiet"])

    def test_late_flush_cannot_overwrite_terminal_record(self):
        tid = self.start()
        self.wait(tid)
        old = self.desk.get(tid)
        old["status"] = "running"
        self.desk.write(tid, old["updated"] - 1, json.dumps(old))
        self.assertEqual(self.on_disk(tid)["status"], "succeeded")

    def test_prompt_progress_deduplicates_and_keeps_newest_within_budget(self):
        events = [dict(kind="message", text="旧" * 3000)] + [
            dict(kind="message", text="新进展") for _ in range(500)
        ]
        events.append(dict(kind="tool", text="不加入提示"))
        self.assertEqual(desk.partial({"events": events}, 8), "旧旧旧旧\n新进展")


if __name__ == "__main__":
    unittest.main()
