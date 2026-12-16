"""Agent Loft's loopback-only HTTP and desktop integration boundary."""

from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import re
import secrets
import signal
import socket
import subprocess
import sys
import threading
from urllib.parse import quote

from desk import Desk


VERSION = "1.5.0"
BUILD = 9
HOST = "127.0.0.1"
WEB = Path(__file__).resolve().parent / "web"
TYPES = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
}
CSP = (
    "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
    "connect-src 'self'; font-src 'self'; img-src 'self' data: blob:; "
    "base-uri 'none'; frame-ancestors 'none'; form-action 'none'; worker-src 'none'"
)
FOLDER_DIALOG = """try
    return POSIX path of (choose folder with prompt "选择 Agent Loft 的工作目录")
on error number -128
    return ""
end try"""
# tkinter needs a main thread. Isolate each picker from the HTTP worker pool.
TK_FOLDER_DIALOG = """
import sys
from tkinter import Tk, filedialog
root = Tk()
root.withdraw()
try:
    root.attributes("-topmost", True)
    selected = filedialog.askdirectory(parent=root, title="选择 Agent Loft 的工作目录", mustexist=True)
    sys.stdout.buffer.write((selected or "").encode("utf-8"))
finally:
    root.destroy()
"""


class Problem(Exception):
    def __init__(self, status, hint):
        self.status = status
        self.hint = hint


def windows_folder():
    """Use the native shell dialog even with the tkinter-free embedded runtime."""
    import ctypes as ct
    from ctypes import wintypes as wt

    class BrowseInfo(ct.Structure):
        _fields_ = [
            ("owner", wt.HWND), ("root", ct.c_void_p), ("display", wt.LPWSTR),
            ("title", wt.LPCWSTR), ("flags", wt.UINT), ("callback", ct.c_void_p),
            ("param", wt.LPARAM), ("image", ct.c_int),
        ]

    shell, ole = ct.WinDLL("shell32"), ct.WinDLL("ole32")
    shell.SHBrowseForFolderW.argtypes = [ct.POINTER(BrowseInfo)]
    shell.SHBrowseForFolderW.restype = ct.c_void_p
    shell.SHGetPathFromIDListEx.argtypes = [ct.c_void_p, wt.LPWSTR, wt.DWORD, wt.DWORD]
    shell.SHGetPathFromIDListEx.restype = wt.BOOL
    ole.CoTaskMemFree.argtypes = [ct.c_void_p]
    ole.CoTaskMemFree.restype = None
    ole.CoUninitialize.restype = None
    # Each HTTP worker needs its own single-threaded COM apartment.
    if ole.CoInitialize(None) < 0:
        raise OSError("COM unavailable")
    try:
        display = ct.create_unicode_buffer(260)
        info = BrowseInfo(
            display=ct.cast(display, wt.LPWSTR), title="选择 Agent Loft 的工作目录",
            flags=0x0001 | 0x0050,  # BIF_RETURNONLYFSDIRS | BIF_USENEWUI
        )
        selected = shell.SHBrowseForFolderW(ct.byref(info))
        if not selected:
            return ""
        try:
            path = ct.create_unicode_buffer(32768)
            if not shell.SHGetPathFromIDListEx(selected, path, len(path), 0):
                raise OSError("Folder path unavailable")
            return path.value
        finally:
            ole.CoTaskMemFree(selected)
    finally:
        ole.CoUninitialize()


def choose_folder():
    mac = sys.platform == "darwin"
    command = ["/usr/bin/osascript", "-e", FOLDER_DIALOG] if mac else [
        sys.executable, "-I", "-B", "-c", TK_FOLDER_DIALOG
    ]
    try:
        if sys.platform == "win32":
            return {"cwd": windows_folder()}
        result = subprocess.run(
            command,
            stdin=subprocess.DEVNULL,
            capture_output=True,
            timeout=180,
            encoding="utf-8",
            check=True,
        )
    except (ImportError, AttributeError, OSError, subprocess.SubprocessError) as exc:
        raise Problem(502, "无法打开文件夹选择器，请直接输入目录的完整路径。") from exc
    path = result.stdout.removesuffix("\n") if mac else result.stdout
    return {"cwd": str(Path(path)) if path else ""}


def open_editor(data):
    if data.get("agent") == "claude":
        bundle, prefix = "com.microsoft.VSCode", "vscode://anthropic.claude-code/open?"
    elif data.get("agent") == "agy":
        bundle, prefix = "com.google.antigravity", "antigravity://open?"
    else:
        raise ValueError("请选择 Claude Code 或 Antigravity。")
    if "session" in data:
        sid = data["session"]
        if (
            data["agent"] != "claude"
            or "prompt" in data
            or not isinstance(sid, str)
            or not re.fullmatch(r"[a-fA-F0-9]{8}(?:-[a-fA-F0-9]{4}){3}-[a-fA-F0-9]{12}", sid)
        ):
            raise ValueError("请指定有效的 Claude Code 会话 ID。")
        uri = prefix + "session=" + sid
    else:
        prompt = data.get("prompt")
        if not isinstance(prompt, str) or not prompt.strip() or "\0" in prompt:
            raise ValueError("请先填写草稿。")
        uri = prefix + "prompt=" + quote(prompt, safe="")
        if len(uri) > 8192:
            raise ValueError("草稿过长，请缩短内容或复制后粘贴到应用。")
    try:
        if sys.platform == "win32":
            os.startfile(uri)
        else:
            command = ["/usr/bin/open", "-b", bundle, uri] if sys.platform == "darwin" else ["xdg-open", uri]
            subprocess.run(
                command, stdin=subprocess.DEVNULL, capture_output=True, timeout=10, check=True
            )
    except (OSError, subprocess.SubprocessError) as exc:
        raise Problem(502, "无法打开编辑器，请检查安装与链接关联，或复制内容后手动粘贴。") from exc
    return {"ok": True}


class Handler(BaseHTTPRequestHandler):
    timeout = 10

    def log_message(self, *args):
        # Requests may contain private task data.
        pass

    def send_error(self, code, message=None, explain=None):
        self.respond(code, {"error": "不支持此请求。"})

    def begin_response(self, status, mime, length=None):
        self.send_response(status)
        self.send_header("Content-Type", mime)
        if length is not None:
            self.send_header("Content-Length", str(length))
        self.send_header("Content-Security-Policy", CSP)
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        self.send_header("Referrer-Policy", "no-referrer")
        self.end_headers()

    def respond(self, status, value, mime=None):
        if mime is None:
            value = json.dumps(value, ensure_ascii=False).encode("utf-8")
            mime = "application/json; charset=utf-8"
        self.begin_response(status, mime, len(value))
        if self.command != "HEAD":
            self.wfile.write(value)

    def events(self):
        # Each connection receives the latest revision immediately, including
        # after a reconnect. Clients get the actual state through /api/state.
        desk = self.server.desk
        revision = -1
        self.begin_response(200, "text/event-stream; charset=utf-8")
        while not self.server.stopping:
            try:
                current = desk.watch(revision, 12.0)
                if self.server.stopping or type(current) is not int:
                    return
                if current == revision:
                    self.wfile.write(b": heartbeat\n\n")
                else:
                    self.wfile.write(f"data: {current}\n\n".encode("ascii"))
                    revision = current
                self.wfile.flush()
            except (OSError, RuntimeError):
                # Headers are already sent. End the stream on disconnect or
                # shutdown instead of writing a second HTTP response.
                return

    def verify(self, path):
        authority = f"{HOST}:{self.server.server_port}"
        headers = self.headers
        if headers.get_all("Host") != [authority]:
            raise Problem(403, "仅允许本机地址。")
        if headers.get_all("Origin", []) not in ([], ["http://" + authority]):
            raise Problem(403, "请求来源无效。")
        navigation = (
            self.command == "GET"
            and path in ("/", "/index.html")
            and headers.get("Sec-Fetch-Mode") == "navigate"
            and headers.get("Sec-Fetch-Dest") == "document"
        )
        if not navigation and headers.get_all("Sec-Fetch-Site", []) not in (
            [],
            ["same-origin"],
            ["none"],
        ):
            raise Problem(403, "拒绝跨站请求。")
        if self.command == "POST":
            tokens = headers.get_all("X-Relay-Token", [])
            if (
                len(tokens) != 1
                or not tokens[0].isascii()
                or not secrets.compare_digest(tokens[0], self.server.token)
            ):
                raise Problem(403, "操作凭据已失效，请刷新页面。")

    def body(self):
        if (
            len(self.headers.get_all("Content-Type", [])) != 1
            or self.headers.get_content_type() != "application/json"
        ):
            raise Problem(415, "请提交 JSON 数据。")
        lengths = self.headers.get_all("Content-Length", [])
        if (
            self.headers.get_all("Transfer-Encoding")
            or len(lengths) != 1
            or not re.fullmatch(r"[0-9]{1,10}", lengths[0])
        ):
            raise Problem(400, "请求长度无效。")
        size = int(lengths[0])
        if size > 1024 * 1024:
            raise Problem(413, "请求数据过大。")
        try:
            raw = self.rfile.read(size)
            data = json.loads(raw.decode("utf-8"))
            if len(raw) != size or not isinstance(data, dict):
                raise ValueError()
            # Reject unpaired surrogates before they can reach persistent storage.
            json.dumps(data, ensure_ascii=False, allow_nan=False).encode("utf-8")
            return data
        except (ValueError, RecursionError):
            raise Problem(400, "需要有效的 JSON 对象。")

    def read(self, path):
        if path == "/health":
            return {"name": "RelayDesk"}, None
        if path == "/api/state":
            cursor = re.fullmatch(r"/api/state\?since=([0-9]{1,16})", self.path)
            state = self.server.desk.state(int(cursor[1])) if cursor else self.server.desk.state()
            if "progress" in state:
                return dict(state, token=self.server.token), None
            return dict(state, version=VERSION, build=BUILD, token=self.server.token), None
        task = re.fullmatch(r"/api/tasks/([a-f0-9]{12})", path)
        if task:
            cursor = re.fullmatch(r"after_round=([0-9]{1,16})", self.path.partition("?")[2])
            if cursor:
                return self.server.desk.get(task[1], after_round=int(cursor[1])), None
            return self.server.desk.get(task[1]), None
        name = "index.html" if path == "/" else path[1:]
        if path.startswith("/") and re.fullmatch(
            r"index\.html|(?:app|office|icons|marked|purify)\.js|style\.css|img/[A-Za-z0-9_-]+\.(?:png|svg)",
            name,
        ):
            file = (self.server.web / name).resolve()
            if file.is_relative_to(self.server.web) and file.is_file():
                return file.read_bytes(), TYPES[file.suffix]
        raise Problem(404, "没有找到请求的资源。")

    def write(self, path, data):
        if path == "/api/folder":
            return choose_folder()
        if path == "/api/open":
            return open_editor(data)
        # Serialize the shutdown decision with submissions, retries and follow-ups.
        with self.server.gate:
            if self.server.stopping:
                raise Problem(503, "服务正在停止。")
            desk = self.server.desk
            if path == "/api/models":
                return {"model_defaults": desk.set_models(data)}
            if path == "/api/tasks":
                return desk.create(data)
            action = re.fullmatch(r"/api/tasks/([a-f0-9]{12})/([a-z_-]+)", path)
            if action:
                return desk.action(action[1], action[2], data)
            if path == "/api/refresh":
                desk.refresh()
            elif path == "/api/shutdown":
                if any(t["status"] in ("queued", "running") for t in desk.state()["tasks"]):
                    raise Problem(409, "还有任务正在排队或执行，请先停止任务或等待完成。")
                self.server.stopping = True
            else:
                raise Problem(404, "没有找到请求的接口。")
            return {"ok": True}

    def dispatch(self):
        shutdown = False
        try:
            path = self.path.partition("?")[0]
            self.verify(path)
            if self.command == "GET" and path == "/api/events":
                return self.events()
            if self.command == "POST":
                value, mime = self.write(path, self.body()), None
                shutdown = path == "/api/shutdown"
            else:
                value, mime = self.read(path)
            self.respond(200, value, mime)
        except Problem as exc:
            self.respond(exc.status, {"error": exc.hint})
        except ValueError as exc:
            self.respond(400, {"error": str(exc)})
        except (ConnectionError, TimeoutError):
            pass
        except subprocess.SubprocessError:
            self.respond(502, {"error": "系统操作失败或超时，请检查应用是否可用。"})
        except Exception:
            self.respond(500, {"error": "本机服务未能完成请求。"})
        finally:
            if shutdown:
                # The handler is on a separate thread from serve_forever.
                self.server.shutdown()

    do_GET = do_POST = dispatch


class RelayServer(ThreadingHTTPServer):
    # On Windows SO_REUSEADDR can allow two listeners on the same port.
    allow_reuse_address = sys.platform != "win32"

    def server_bind(self):
        if sys.platform == "win32":
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        super().server_bind()

    def shutdown(self):
        self.stopping = True
        super().shutdown()

    def server_close(self):
        self.stopping = True
        try:
            if getattr(self, "desk", None) is not None:
                self.desk.close()
                self.desk = None
        finally:
            super().server_close()


def server(port=None, desk_factory=None, web=WEB):
    if port is None:
        port = int(os.environ.get("RELAY_PORT", "47831"))
        if not 1 <= port <= 65535:
            raise ValueError("RELAY_PORT 需为 1 到 65535 之间的整数。")
    # Bind before Desk can recover interrupted jobs. A duplicate start must
    # never rewrite task files while another server is running.
    httpd = RelayServer((HOST, port), Handler)
    try:
        httpd.token = secrets.token_urlsafe(32)
        httpd.web = Path(web).resolve()
        httpd.gate = threading.Lock()
        httpd.stopping = False
        httpd.desk = (desk_factory or Desk)()
        return httpd
    except BaseException:
        httpd.server_close()
        raise


if __name__ == "__main__":
    os.umask(0o077)
    with server() as service:
        signal.signal(
            signal.SIGTERM, lambda *_: threading.Thread(target=service.shutdown, daemon=True).start()
        )
        try:
            service.serve_forever(poll_interval=0.2)
        except KeyboardInterrupt:
            pass
