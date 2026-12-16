"""Exercise real loopback HTTP with a fake task desk and mocked native apps."""

import http.client
import json
import os
from pathlib import Path
import plistlib
import sys
import tempfile
import threading
import unittest
from unittest.mock import Mock, call, patch
from urllib.parse import parse_qs, urlparse

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import server


TASK = "012345abcdef"
SESSION = "00000000-0000-0000-0000-000000000001"


class HTTPTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.web = Path(tmp.name) / "web"
        self.web.mkdir()
        (self.web / "index.html").write_text("home")
        (self.web / "img").mkdir()
        (self.web / "img/codex.svg").write_text("<svg/>")
        (self.web.parent / "secret").write_text("never serve")
        try:
            (self.web / "app.js").symlink_to(self.web.parent / "secret")
        except OSError:
            # Windows may require Developer Mode to create symlinks.
            if sys.platform != "win32":
                raise
        self.desk = Mock()
        self.desk.state.return_value = {"tasks": []}
        self.httpd = server.server(0, lambda: self.desk, self.web)
        self.addCleanup(self.httpd.server_close)
        self.worker = threading.Thread(target=self.httpd.serve_forever, args=(0.02,), daemon=True)
        self.worker.start()
        self.addCleanup(self.worker.join, 1)
        self.addCleanup(self.httpd.shutdown)
        self.origin = f"http://127.0.0.1:{self.httpd.server_port}"
        self.token = self.request("/api/state")["token"]

    def request(self, path, data=None, expected=200, headers=None, method=None, raw=False):
        h = {}
        if data is not None:
            h["Content-Type"] = "application/json"
            h["X-Relay-Token"] = self.token
            if not isinstance(data, bytes):
                data = json.dumps(data).encode()
        conn = http.client.HTTPConnection(*self.httpd.server_address, timeout=3)
        try:
            conn.request(
                method or ("POST" if data is not None else "GET"), path, data, {**h, **(headers or {})}
            )
            response = conn.getresponse()
            body = response.read()
            self.assertEqual(response.status, expected, body)
            self.assertNotIn("Access-Control-Allow-Origin", response.headers)
            self.assertEqual(response.headers["Cache-Control"], "no-store")
            self.assertIn("frame-ancestors 'none'", response.headers["Content-Security-Policy"])
            if raw:
                return body
            self.assertTrue(response.headers["Content-Type"].startswith("application/json"))
            value = json.loads(body)
            if expected >= 400:
                self.assertEqual(list(value), ["error"])
            return value
        finally:
            conn.close()

    def test_service_and_mac_versions_match(self):
        info = Path(__file__).resolve().parents[1] / "native/Info.plist"
        version = plistlib.loads(info.read_bytes())["CFBundleShortVersionString"]
        state = self.request("/api/state")
        self.assertEqual(state["version"], version)
        self.assertEqual(str(state["build"]), plistlib.loads(info.read_bytes())["CFBundleVersion"])

    def test_progress_cursor_preserves_version_and_models_on_fallback(self):
        self.desk.state.return_value = {"revision": 42, "progress": []}
        self.assertEqual(self.request("/api/state?since=42"), {
            "revision": 42, "progress": [], "token": self.token,
        })
        self.desk.state.assert_called_with(42)
        full = {"revision": 43, "tasks": [], "model_defaults": {"agy": "custom"}}
        self.desk.state.return_value = full
        expected = dict(full, token=self.token, version=server.VERSION, build=server.BUILD)
        self.assertEqual(self.request("/api/state?since=42"), expected)
        self.desk.state.assert_called_with(42)
        for value in ("", "-1", "bad", "9" * 17, "42&since=43"):
            self.assertEqual(self.request("/api/state?since=" + value), expected)
            self.desk.state.assert_called_with()
        self.request("/api/state?since=42", expected=403, headers={"Origin": "null"})

    def test_loop_archive_cursor_returns_only_newly_finished_rounds(self):
        self.desk.get.return_value = {"id": TASK, "round": 13, "rounds": [{"round": 12}]}
        path = f"/api/tasks/{TASK}"
        result = self.request(path + "?after_round=11")
        self.assertEqual(result["rounds"], [{"round": 12}])
        self.desk.get.assert_called_once_with(TASK, after_round=11)
        for bad in ("-1", "1&after_round=2", "null", "1" * 17):
            self.request(path + "?after_round=" + bad)
            self.desk.get.assert_called_with(TASK)

    def test_model_changes_require_token_and_use_only_the_post_body(self):
        values = {"agy": "gemini-example", "claude": ""}
        self.desk.set_models.return_value = values
        self.request("/api/models", values, 403, {"X-Relay-Token": "invalid"})
        self.request("/api/models", expected=404)
        self.desk.set_models.assert_not_called()
        self.assertEqual(self.request("/api/models", values), {"model_defaults": values})
        self.desk.set_models.assert_called_once_with(values)
        self.desk.set_models.side_effect = ValueError("invalid")
        self.request("/api/models", {"other": 1}, 400)
        self.desk.create.assert_not_called()

    def test_health_and_assets(self):
        self.assertEqual(self.httpd.server_address[0], "127.0.0.1")
        self.assertEqual(self.request("/health"), {"name": "RelayDesk"})
        self.assertEqual(
            self.request(
                "/?tab=desk",
                raw=True,
                headers={
                    "Sec-Fetch-Site": "cross-site",
                    "Sec-Fetch-Mode": "navigate",
                    "Sec-Fetch-Dest": "document",
                },
            ),
            b"home",
        )
        self.assertEqual(self.request("/img/codex.svg", raw=True), b"<svg/>")
        for path in ("/app.js", "/img/../../secret", "/%2e%2e/secret", "/server.py", "/img", "/web/"):
            self.request(path, expected=404)

    def test_origin_and_token(self):
        for headers in (
            {"Host": "other.test"},
            {"Origin": "null"},
            {"Origin": "http://127.0.0.1:1"},
            {"Sec-Fetch-Site": "cross-site"},
            {"Sec-Fetch-Site": "same-site"},
        ):
            self.request("/api/state", expected=403, headers=headers)
            self.request("/api/events", expected=403, headers=headers)
            self.request("/api/tasks", {}, 403, headers)
        self.desk.watch.assert_not_called()
        self.request("/api/refresh", {}, 403, {"X-Relay-Token": "wrong"})
        self.request("/api/refresh", method="POST", expected=403)
        self.request("/api/refresh", method="OPTIONS", expected=501)
        self.desk.create.assert_not_called()
        self.desk.refresh.assert_not_called()
        self.request(
            "/api/refresh", {}, headers={"Origin": self.origin, "Sec-Fetch-Site": "same-origin"}
        )
        self.desk.refresh.assert_called_once_with()

    def test_event_stream_only_sends_revisions_and_heartbeats(self):
        updates = iter([0, 0, 7])
        waiting = threading.Event()
        closed = threading.Event()

        def watch(previous, timeout):
            current = next(updates, None)
            if current is None:
                waiting.set()
                closed.wait(3)
                return previous + 1
            return current

        self.desk.watch.side_effect = watch
        self.desk.close.side_effect = closed.set
        conn = http.client.HTTPConnection(*self.httpd.server_address, timeout=3)
        self.addCleanup(conn.close)
        conn.request(
            "GET",
            "/api/events",
            headers={"Origin": self.origin, "Sec-Fetch-Site": "same-origin", "Last-Event-ID": "99"},
        )
        with conn.getresponse() as stream:
            self.assertEqual(stream.status, 200)
            self.assertEqual(stream.headers.get_content_type(), "text/event-stream")
            self.assertNotIn("Content-Length", stream.headers)
            self.assertNotIn("Access-Control-Allow-Origin", stream.headers)
            self.assertEqual(stream.headers["Cache-Control"], "no-store")
            self.assertEqual(stream.headers["Cross-Origin-Resource-Policy"], "same-origin")
            for event in (b"data: 0\n", b": heartbeat\n", b"data: 7\n"):
                self.assertEqual(stream.readline(), event)
                self.assertEqual(stream.readline(), b"\n")
            self.assertTrue(waiting.wait(1))
            self.assertEqual(
                self.desk.watch.call_args_list,
                [call(-1, 12.0), call(0, 12.0), call(0, 12.0), call(7, 12.0)],
            )
            self.assertEqual(self.request("/api/state")["token"], self.token)
            self.request("/api/shutdown", {})
            self.worker.join(1)
            self.httpd.server_close()
            self.assertEqual(stream.read(), b"")

    def test_event_stream_exits_on_broken_pipe(self):
        handler = Mock()
        handler.server.stopping = False
        handler.server.desk.watch.return_value = 1
        handler.wfile.write.side_effect = BrokenPipeError()
        server.Handler.events(handler)
        handler.server.desk.watch.assert_called_once_with(-1, 12.0)
        handler.wfile.write.assert_called_once_with(b"data: 1\n\n")

    def test_request_validation(self):
        self.request("/api/tasks", {}, 415, {"Content-Type": "text/plain"})
        self.request("/api/tasks", {}, 413, {"Content-Length": str(2**21)})
        self.request("/api/tasks", {}, 400, {"Transfer-Encoding": "chunked"})
        for data in (b"[]", b"no-json", b'{"a":NaN}', b'{"prompt":"\\ud800"}'):
            self.request("/api/tasks", data, 400)
        self.desk.create.assert_not_called()

    def test_actions(self):
        task = {"id": TASK}
        self.desk.create.return_value = task
        self.desk.get.return_value = task
        self.desk.action.return_value = task
        self.assertEqual(self.request("/api/tasks", {"prompt": "p"}), task)
        self.desk.create.assert_called_once_with({"prompt": "p"})
        self.assertEqual(self.request("/api/tasks/" + TASK), task)
        self.desk.get.assert_called_once_with(TASK)
        self.request(f"/api/tasks/{TASK}/follow", {"question": "继续"})
        self.desk.action.assert_called_once_with(TASK, "follow", {"question": "继续"})
        self.desk.action.side_effect = ValueError("无效任务")
        self.request(f"/api/tasks/{TASK}/delete", {}, 400)

    @patch("server.sys.platform", "darwin")
    @patch("server.subprocess.run")
    def test_native_operations(self, run):
        run.return_value.stdout = "/tmp/我的 项目/\n"
        self.assertEqual(self.request("/api/folder", {}), {"cwd": str(Path("/tmp/我的 项目"))})
        self.assertEqual(run.call_args.args[0][0], "/usr/bin/osascript")
        run.return_value.stdout = "\n"
        self.assertEqual(self.request("/api/folder", {}), {"cwd": ""})
        prompt = "中文 /&session=bad?#%\n$()"
        for agent, bundle in (("claude", "com.microsoft.VSCode"), ("agy", "com.google.antigravity")):
            self.request("/api/open", {"agent": agent, "prompt": prompt})
            args = run.call_args.args[0]
            self.assertEqual(args[:3], ["/usr/bin/open", "-b", bundle])
            self.assertEqual(len(args), 4)
            self.assertEqual(parse_qs(urlparse(args[-1]).query), {"prompt": [prompt]})
        self.request("/api/open", {"agent": "claude", "session": SESSION})
        self.assertEqual(
            run.call_args.args[0][-1], "vscode://anthropic.claude-code/open?session=" + SESSION
        )
        run.reset_mock()
        for invalid in (
            {"agent": "agy", "session": SESSION},
            {"agent": "x", "prompt": "hello"},
            {"agent": "claude", "session": SESSION + "&extra"},
            {"agent": "agy", "prompt": "中" * 1000},
        ):
            self.request("/api/open", invalid, 400)
        run.assert_not_called()

    def test_windows_operations(self):
        with (
            patch("server.sys.platform", "win32"),
            patch("server.windows_folder") as picker,
            patch("server.os.startfile", create=True) as open_uri,
        ):
            picker.return_value = r"C:\我的 项目"
            self.assertEqual(self.request("/api/folder", {}), {"cwd": r"C:\我的 项目"})
            picker.return_value = ""
            self.assertEqual(self.request("/api/folder", {}), {"cwd": ""})
            picker.side_effect = OSError("shell dialog unavailable")
            self.request("/api/folder", {}, 502)
            prompt = "确认 & %PATH% /?#"
            self.request("/api/open", {"agent": "agy", "prompt": prompt})
            uri = urlparse(open_uri.call_args.args[0])
            self.assertEqual(uri.scheme, "antigravity")
            self.assertEqual(parse_qs(uri.query), {"prompt": [prompt]})
            self.request("/api/open", {"agent": "claude", "session": SESSION})
            open_uri.assert_called_with("vscode://anthropic.claude-code/open?session=" + SESSION)
            open_uri.side_effect = OSError("missing protocol")
            self.request("/api/open", {"agent": "claude", "prompt": prompt}, 502)

    def test_bind_before_desk(self):
        factory = Mock()
        with patch.dict(os.environ, {"RELAY_PORT": str(self.httpd.server_port)}):
            with self.assertRaises(OSError):
                server.server(desk_factory=factory)
        factory.assert_not_called()

    def test_graceful_shutdown(self):
        for status in ("queued", "running"):
            self.desk.state.return_value = {"tasks": [{"status": status}]}
            self.request("/api/shutdown", {}, 409)
        self.desk.state.return_value = {"tasks": [{"status": "waiting"}]}
        self.assertEqual(self.request("/api/shutdown", {}), {"ok": True})
        self.worker.join(1)
        self.assertFalse(self.worker.is_alive())
        self.httpd.server_close()
        self.desk.close.assert_called_once_with()


if __name__ == "__main__":
    unittest.main()
