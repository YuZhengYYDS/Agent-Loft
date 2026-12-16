"""Run one local CLI turn. Prompts go via stdin, never shell or argv."""

import json
import os
from pathlib import Path
import queue
import re
import selectors
import signal
import subprocess
import tempfile
import threading
import time
from contextlib import closing, contextmanager, nullcontext


WINDOWS = os.name == "nt"
TIMEOUT = 30 * 60
_TEXT_INSTRUCTION = (
    "本轮仅用纯文本回答。只依据对话中已有材料，不调用任何工具，不执行命令，不读取或写入文件，"
    "不联网。缺少材料时明确说明，不能声称完成了未执行的操作。\n\n"
)
_DENY_ACTIONS = ("read_file", "write_file", "read_url", "execute_url", "command", "unsandboxed", "mcp")
_SOFT_DENIAL = re.compile(
    rb'Print mode: soft-denying tool confirmation "([A-Za-z_][A-Za-z0-9_.-]{0,63})" at step [0-9]+'
)
_COMMAND_DENIAL = re.compile(r"\buser denied permission to run command\b", re.I)
_FILE_DENIAL = re.compile(
    r'^(?:permission check failed for (?P<operation>read_file|write_file) "[^\r\n]*": )?'
    r'user denied permission for (?P<tool>read_file|write_file)\((?P<path>[^\r\n]*)\)[ \t]*\r?$',
    re.M,
)
_PERMISSION_REFUSED = re.compile(
    r"\b(?:permission|approval|confirmation)\s+(?:was\s+)?(?:denied|refused|rejected|required)\b"
    r"|\b(?:denied|refused|rejected)\s+(?:the\s+)?(?:tool|command|permission|approval)\b"
    r"|\b(?:not allowed|blocked by (?:policy|permissions))\b",
    re.I,
)
_SHELL_TOOLS = ("Bash", "bash", "run_command")
_TOOL_NAME = re.compile(r"[A-Za-z_][A-Za-z0-9_.-]{0,63}")


class ToolDenied(RuntimeError):
    """A tool permission refusal, safe to show in the UI.

    Only fixed wording and a whitelisted activity label reach the message. Raw tool
    names, arguments, stderr and model text never do.
    """

    def __init__(self, agent="agy", tool="Bash", *, automatic=False, git_metadata=False):
        shell = tool in _SHELL_TOOLS
        self.agent = agent
        self.tool = tool if _TOOL_NAME.fullmatch(str(tool)) else "tool"
        self.code = f"{agent}_{'bash' if shell else 'tool'}_denied"
        who = {"agy": "Antigravity", "claude": "Claude Code"}.get(agent, "成员")
        label = "Bash 命令" if shell else _ACTIVITIES.get(self.tool, "调用工具")
        if automatic:
            text = f"{who} 在非交互模式下自动拒绝了「{label}」的审批请求。"
        else:
            text = f"{who} 的「{label}」操作受权限限制。"
        if git_metadata:
            text += "受限目标位于 Git 元数据目录（.git）内。"
        super().__init__(text)


_SESSION = re.compile(r"[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}")
_MODEL_ID = re.compile(r"[A-Za-z0-9][A-Za-z0-9._/:+@() \[\]-]*")
_ACTIVITIES = {
    "command_execution": "执行命令",
    "run_command": "执行命令",
    "file_change": "修改文件",
    "write_to_file": "写入文件",
    "write_file": "写入文件",
    "replace_file_content": "修改文件",
    "multi_replace_file_content": "修改文件",
    "view_file": "读取文件",
    "read_file": "读取文件",
    "read_url": "读取网页",
    "execute_url": "访问网页",
    "command": "执行命令",
    "grep_search": "搜索内容",
    "list_dir": "查看目录",
    "find_by_name": "查找文件",
    "mcp_tool_call": "调用外部工具",
    "web_search": "网页搜索",
    "Read": "读取文件",
    "Glob": "查找文件",
    "Grep": "搜索内容",
    "Edit": "修改文件",
    "Write": "写入文件",
    "Bash": "执行命令",
    "ask_permission": "请求权限",
}


def validate_model(value: str) -> str:
    """Return a CLI model identifier or the empty string for the CLI default."""
    if not isinstance(value, str) or len(value) > 160:
        raise ValueError("模型名称必须是 160 字以内的文本。")
    value = value.strip(" ")
    if value and (not _MODEL_ID.fullmatch(value) or " --" in value):
        raise ValueError("模型名称应以英文字母或数字开头，请检查是否包含多余的符号或命令行参数。")
    return value


def _command(agent, executable, prompt, mode, session, *, text_only=False, dispatch=False, model=""):
    if mode not in ("plan", "edit") or (session and not _SESSION.fullmatch(session)):
        raise RuntimeError("无效的执行模式或会话 ID。")
    model = validate_model(model)
    model_args = ["--model", model] if model else []
    edit = mode == "edit" and not text_only
    if text_only:
        prompt = _TEXT_INSTRUCTION + prompt
    if agent == "codex":
        args = [
            executable,
            "exec",
            *model_args,
            "--json",
            "--skip-git-repo-check",
            "--sandbox",
            "workspace-write" if edit else "read-only",
        ]
        if dispatch:
            args.extend(["-c", 'model_reasoning_effort="low"'])
        if session:
            args.extend(["resume", session])
        args.append("-")
    elif agent == "claude":
        # Restrict file tools to this workspace. Keep subscription login and history.
        args = [
            executable,
            "--print",
            *model_args,
            "--verbose",
            "--output-format",
            "stream-json",
            "--restricted",
            "--strict-mcp-config",
            "--disable-slash-commands",
            "--permission-prompts",
            "none",
            "--permission-mode",
            "acceptEdits" if edit else "plan",
            "--tools",
            "" if text_only else ("Read,Glob,Grep,Edit,Write" if edit else "Read,Glob,Grep"),
        ]
        if session:
            args.extend(["--resume", session])
    elif agent == "agy":
        args = [
            executable,
            *model_args,
            "--mode",
            "accept-edits" if edit else "plan",
            "--sandbox",
            "--disable-slash-commands",
            "--input-format",
            "stream-json",
            "--output-format",
            "stream-json",
        ]
        if text_only:
            settings = {"permissions": {"deny": [name + "(*)" for name in _DENY_ACTIONS]}}
        elif WINDOWS:
            # Do not assume a POSIX shell or broaden native command permissions.
            settings = {}
        else:
            # Match only the literal directory listing, with no paths or extra flags.
            settings = {"permissions": {"allow": ["command(regex:^ls -la$)"]}}
        args.extend(["--settings", json.dumps(settings)])
        if session:
            args.extend(["--conversation", session])
        prompt = json.dumps({"event": "user", "message": {"content": prompt}}, ensure_ascii=False) + "\n"
    else:
        raise RuntimeError("未知的 Agent。")
    return args, prompt.encode("utf-8")


_QUOTA = r"quota|rate.limit|usage.limit|\b429\b|resource.exhausted|credit balance"
_LOGIN = r"not logged|\blogin\b|log in|sign.in|unauth|\b401\b|authentication|api.key"
_MODEL_ERROR = (
    r"\b(?:invalid|unknown|unsupported|unrecognized|unavailable|could not find) model\b"
    r"|\bmodel_(?:not_found|unavailable|not_supported)\b"
    r"|\bmodel\b[^\r\n]{0,180}?\b(?:not (?:found|available|supported|recognized)|"
    r"unavailable|does not exist|may not exist|access denied)\b"
    r"|\b(?:do not|don't) have access to (?:the |this )?model\b"
)
_INFRASTRUCTURE = re.compile("|".join((_QUOTA, _LOGIN, _MODEL_ERROR)), re.I)


def _diagnosis(detail, code):
    # Never pass stderr or arbitrary error payloads through to the UI.
    for pattern, hint in [
        (
            _QUOTA,
            "额度不足或请求过于频繁，请检查账户额度，稍后重试。",
        ),
        (
            _LOGIN,
            "登录状态异常，请在对应的命令行工具中重新登录。",
        ),
        (
            _MODEL_ERROR,
            "所选模型不可用，请检查模型名称和账号权限，或换用其他模型后重试。",
        ),
        (
            r"(?:session|conversation|thread).*?(?:not found|unknown|invalid)",
            "会话不可用，请检查所在项目和会话 ID，或新建任务。",
        ),
        (
            r"unrecognized|unknown option|unknown flag|unexpected argument|flag provided",
            "命令行工具不支持所需参数，请检查版本。",
        ),
        (
            r"permission denied|access denied|forbidden|\b403\b|sandbox violation|\beperm\b|operation not permitted",
            "执行受权限限制，请检查项目权限和任务模式。",
        ),
        (
            r"network|connection|connect |timed out|timeout|dns|tls|reconnecting",
            "连接服务失败，请检查本机网络和代理设置。",
        ),
    ]:
        if re.search(pattern, detail, re.I):
            return hint
    if code:
        return f"命令行工具异常退出（代码 {code}），请检查登录状态和工具版本。"
    return "未收到完整的最终回复，请检查对应的命令行工具。"


def _agy_error(value):
    """Read only diagnostic strings. Never stringify an entire tool or result object."""
    if isinstance(value, str):
        return value
    if isinstance(value, dict):
        keys = ("type", "message", "detail", "error")
        return "\n".join(value[k] for k in keys if isinstance(value.get(k), str))
    return ""


def _file_denial(detail):
    match = _FILE_DENIAL.search(detail)
    if not match or match["operation"] not in (None, match["tool"]):
        return None
    # Retain the category only. Do not access, resolve or report the rejected path.
    target = "/" + match["path"].strip('"').replace("\\", "/")
    return match["tool"], "/.git/" in target and "/../" not in target + "/"


class _Events:
    """Hold one public message until we know whether it is the final response."""

    def __init__(self, agent, emit, expected, text_only=False):
        self.agent = agent
        self.parse = getattr(self, agent)
        self.emit = emit
        self.expected = expected
        self.text_only = text_only
        # Name of the first tool whose confirmation was refused, if any.
        self.denied = ""
        self.file_denial = None
        self.soft_denial = ""
        self.session = ""
        self.pending = ""
        self.answer = ""
        self.error = ""
        self.last_step = None

    def identify(self, value):
        if not self.session and isinstance(value, str) and _SESSION.fullmatch(value):
            if self.expected and value.lower() != self.expected.lower():
                raise RuntimeError("工具返回的会话 ID 与指定 ID 不一致，已停止。")
            self.session = value
            self.emit("session", value)

    def flush(self):
        if self.pending.strip():
            self.emit("message", self.pending.strip())
        self.pending = ""

    def tool(self, name):
        if self.text_only:
            raise RuntimeError("纯文本任务尝试调用工具，已停止。")
        self.flush()
        self.emit("tool", _ACTIVITIES.get(name, "调用工具"))

    def codex(self, event):
        kind = event.get("type")
        item = event.get("item") or {}
        if (
            self.text_only
            and kind in ("item.started", "item.completed")
            and item.get("type") not in ("agent_message", "reasoning")
        ):
            self.tool(item.get("type"))
        if kind == "thread.started":
            self.identify(event.get("thread_id"))
        elif kind == "item.started" and item.get("type") in _ACTIVITIES:
            self.tool(item["type"])
        elif kind == "item.completed" and item.get("type") == "agent_message":
            self.flush()
            self.pending = item.get("text") or ""
            if item.get("phase") == "commentary":
                self.flush()
        elif kind == "turn.completed":
            self.answer = self.pending
        elif kind in ("turn.failed", "error"):
            self.error = str(event.get("error") or event.get("message") or "")

    def claude(self, event):
        if event.get("parent_tool_use_id"):
            if self.text_only:
                self.tool("subagent")
            return
        kind = event.get("type")
        if kind in ("system", "assistant", "result"):
            self.identify(event.get("session_id"))
        if kind == "assistant" and not event.get("error"):
            for block in event["message"]["content"]:
                if block.get("type") in ("tool_use", "server_tool_use", "mcp_tool_use"):
                    self.tool(block.get("name"))
                elif block.get("type") == "text":
                    self.pending += block.get("text") or ""
        elif kind == "result":
            if event.get("is_error") or event.get("subtype") != "success":
                self.error = str(event.get("errors") or event.get("result") or "")
                denials = event.get("permission_denials")
                if isinstance(denials, list) and denials and isinstance(denials[0], dict):
                    self.denied = self.denied or str(denials[0].get("tool_name") or "tool")
            else:
                self.answer = event.get("result") or ""

    def agy(self, event):
        kind = event.get("event")
        body = event.get(kind) or {}
        self.identify(event.get("conversation_id") or body.get("conversation_id"))
        if kind == "step_update":
            if body.get("step_type") == "agent_response":
                self.pending += body.get("text_delta") or ""
            elif body.get("step_type") == "tool":
                # Read only the error field. Tool output may hold private data.
                info = body.get("tool_info")
                tool_error = info.get("error") if isinstance(info, dict) else None
                reason = _agy_error(body.get("error")) + "\n" + _agy_error(tool_error)
                if not self.file_denial:
                    self.file_denial = _file_denial(reason)
                refused = isinstance(tool_error, dict) and tool_error.get("type") == "PERMISSION_DENIED"
                if not self.denied and (refused or _PERMISSION_REFUSED.search(reason)):
                    self.denied = str(body.get("tool_name") or "tool")
                index = body.get("step_index")
                if index is None or index != self.last_step:
                    self.last_step = index
                    self.tool(body.get("tool_name"))
        elif kind == "result":
            if (
                body.get("status") == "SUCCESS"
                and not body.get("finished_reason")
                and not body.get("error")
            ):
                self.answer = body.get("response") or ""
            else:
                # An ERROR result may include plausible model prose in response.
                # It is neither a successful answer nor evidence of a denial.
                self.error = "\n".join(
                    _agy_error(body.get(key)) for key in ("error", "detail", "finished_reason")
                )

    def line(self, line):
        try:
            event = json.loads(line)
        except (ValueError, RecursionError):
            return
        if isinstance(event, dict):
            self.parse(event)


def _denied(events, detail, log):
    """Prefer the CLI's explicit print-mode marker to a generic tool error."""
    # The diagnostic fd is private to this invocation. Never parse tool output,
    # model text, or a global log. Only this exact CLI marker is read from disk.
    if events.agent != "agy":
        return ToolDenied(events.agent, events.denied) if events.denied else None
    found = _SOFT_DENIAL.search(detail.encode())
    if not events.soft_denial and not found and log is not None:
        if isinstance(log, Path):
            # The Windows child has exited and closed its named diagnostic file.
            try:
                with log.open("rb") as source:
                    found = _scan_log(source)
            except OSError:
                pass
        else:
            found = _scan_log(log)
    automatic = events.soft_denial or (found.group(1).decode() if found else "")
    file_denial = _file_denial(detail) or events.file_denial
    if file_denial:
        tool, git_metadata = file_denial
        return ToolDenied("agy", tool, automatic=automatic == tool, git_metadata=git_metadata)
    if automatic:
        return ToolDenied("agy", automatic, automatic=True)
    if _COMMAND_DENIAL.search(detail):
        return ToolDenied("agy", "Bash")
    if events.denied:
        return ToolDenied("agy", events.denied)
    for line in detail.splitlines():
        if re.search(r"\b(?:bash|run_command)\b", line, re.I) and _PERMISSION_REFUSED.search(line):
            return ToolDenied("agy", "Bash")
    return None


def _scan_log(log):
    offset, carry = 0, b""
    while True:
        chunk = log.read(65536) if WINDOWS else os.pread(log.fileno(), 65536, offset)
        if not chunk:
            return None
        found = _SOFT_DENIAL.search(carry + chunk)
        if found:
            return found
        carry = chunk[-160:]
        offset += len(chunk)


def _check(stop, deadline):
    if stop.is_set():
        raise RuntimeError("任务已停止。")
    if time.monotonic() >= deadline:
        raise RuntimeError("任务运行超时，已停止。")


def _posix_chunks(proc, payload, stop, deadline):
    remaining = memoryview(payload)
    with selectors.DefaultSelector() as poller:
        os.set_blocking(proc.stdin.fileno(), False)
        poller.register(proc.stdin, selectors.EVENT_WRITE)
        poller.register(proc.stdout, selectors.EVENT_READ)
        poller.register(proc.stderr, selectors.EVENT_READ)
        while True:
            _check(stop, deadline)
            code = proc.poll()
            if code is not None and not poller.get_map():
                break
            ready = poller.select(0.1)
            if not ready and code is not None:
                # A descendant may still hold an inherited pipe open.
                break
            for key, _ in ready:
                stream = key.fileobj
                if stream is proc.stdin:
                    try:
                        remaining = remaining[os.write(key.fd, remaining[:16384]) :]
                        if remaining:
                            continue
                    except BlockingIOError:
                        continue
                    except BrokenPipeError:
                        pass
                    poller.unregister(stream)
                    stream.close()
                    continue
                data = os.read(key.fd, 65536)
                if not data:
                    poller.unregister(stream)
                else:
                    yield stream, data


def _thread_chunks(proc, payload, stop, deadline):
    """Windows selectors cannot wait on anonymous pipes. Drain both streams
    independently even if stdin blocks or a CLI keeps logging after success.
    """
    chunks = queue.Queue(maxsize=16)
    discard = threading.Event()

    def publish(stream, data):
        while not discard.is_set():
            try:
                chunks.put((stream, data), timeout=0.1)
                return
            except queue.Full:
                continue

    def read(stream):
        try:
            while True:
                chunk = stream.read(65536)
                if not chunk:
                    break
                publish(stream, chunk)
        except (ValueError, OSError):
            # The owner may have closed the handle during cancellation.
            pass
        finally:
            publish(stream, b"")

    def write():
        try:
            with proc.stdin as stream:
                remaining = memoryview(payload)
                while remaining:
                    size = stream.write(remaining[:16384])
                    if not size:
                        break
                    remaining = remaining[size:]
        except (ValueError, OSError):
            # Early CLI exits surface through the exit status and diagnostics.
            pass

    try:
        for stream in (proc.stdout, proc.stderr):
            threading.Thread(target=read, args=(stream,), daemon=True, name="agent-read").start()
        threading.Thread(target=write, daemon=True, name="agent-write").start()
        readers = 2
        while readers or proc.poll() is None:
            _check(stop, deadline)
            try:
                stream, data = chunks.get(timeout=0.1)
            except queue.Empty:
                # A descendant can keep a pipe open after CLI exit.
                if proc.poll() is not None:
                    break
                continue
            if data:
                yield stream, data
            else:
                readers -= 1
    finally:
        # Readers keep draining without retaining data until the reaper closes
        # the process. Never let a closed consumer leave a queue producer stuck.
        discard.set()


def _exchange(proc, payload, events, stop, log=None):
    """Share framing, diagnostics and cancellation across platform transports."""
    deadline = time.monotonic() + TIMEOUT
    tail = b""
    buffer = bytearray()
    transport = _thread_chunks if WINDOWS else _posix_chunks
    with closing(transport(proc, payload, stop, deadline)) as chunks:
        for stream, data in chunks:
            if stream is proc.stderr:
                found = log is not None and _SOFT_DENIAL.search(tail[-160:] + data)
                if found and not events.soft_denial:
                    events.soft_denial = found.group(1).decode()
                tail = (tail + data)[-8192:]
            else:
                buffer.extend(data)
                if len(buffer) > 16 * 1024 * 1024:
                    raise RuntimeError("单条工具消息过大，已停止执行。")
                if b"\n" in data:
                    *lines, buffer = buffer.split(b"\n")
                    for line in lines:
                        if line:
                            events.line(line)
                            if events.answer.strip():
                                if stop.is_set():
                                    raise RuntimeError("任务已停止。")
                                return events.answer.strip()
    code = proc.poll()
    if buffer:
        events.line(buffer)
    if stop.is_set():
        raise RuntimeError("任务已停止。")
    if not events.answer.strip():
        stderr = "\n" + tail.decode("utf-8", "replace")
        # A final login, quota or model error takes precedence over an earlier denial.
        # File names such as login.py or quota.txt are not service errors.
        error = _FILE_DENIAL.sub("", events.error) if events.agent == "agy" else events.error
        if not _INFRASTRUCTURE.search(error):
            denial = _denied(events, events.error + stderr, log)
            if denial:
                raise denial
        raise RuntimeError(_diagnosis(error + stderr, code))
    return events.answer.strip()


def _reap_windows(proc, log):
    """Pipe threads discard trailing diagnostics while the CLI exits."""
    try:
        with proc:
            try:
                proc.wait(timeout=180)
            except subprocess.TimeoutExpired:
                proc.kill()
    finally:
        if log is not None:
            log.unlink(missing_ok=True)


def _reap_posix(proc):
    """Discard post-turn diagnostics without blocking the next task or retaining output."""
    with proc, selectors.DefaultSelector() as poller:
        proc.stdin.close()
        for stream in (proc.stdout, proc.stderr):
            poller.register(stream, selectors.EVENT_READ)
        deadline = time.monotonic() + 180
        while proc.poll() is None:
            # Only the CLI itself can be stalled during teardown. Avoid signalling
            # the process group here, which may include independent tool processes.
            if time.monotonic() >= deadline:
                proc.terminate()
                try:
                    proc.wait(timeout=3)
                except subprocess.TimeoutExpired:
                    proc.kill()
                break
            for key, _ in poller.select(0.25):
                if not os.read(key.fd, 65536):
                    poller.unregister(key.fileobj)


def _terminate(proc):
    if WINDOWS:
        # Use the system tool by absolute path, never search the project or
        # invoke a command interpreter. Fall back to killing the direct child.
        if proc.poll() is None:
            system = Path(os.environ.get("SystemRoot", r"C:\Windows")) / "System32"
            try:
                if system.is_absolute():
                    subprocess.run(
                        [str(system / "taskkill.exe"), "/PID", str(proc.pid), "/T", "/F"],
                        stdin=subprocess.DEVNULL,
                        stdout=subprocess.DEVNULL,
                        stderr=subprocess.DEVNULL,
                        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
                        timeout=1.5,
                    )
            except (OSError, subprocess.TimeoutExpired):
                pass
            if proc.poll() is None:
                proc.kill()
        proc.wait()
        return
    # Descendants can ignore TERM and outlive the group leader.
    try:
        os.killpg(proc.pid, signal.SIGTERM)
        deadline = time.monotonic() + 0.65
        while time.monotonic() < deadline:
            proc.poll()
            os.killpg(proc.pid, 0)
            time.sleep(0.04)
        os.killpg(proc.pid, signal.SIGKILL)
    except (ProcessLookupError, PermissionError):
        # macOS can report EPERM as a group is reaped. Keep the original
        # task error, and ensure our direct child cannot hang on cleanup.
        if proc.poll() is None:
            proc.kill()
    proc.wait()


@contextmanager
def _private_log():
    """Use an anonymous log when possible. Some hosts cannot reopen /dev/fd."""
    with tempfile.TemporaryFile() as log:
        path = f"/dev/fd/{log.fileno()}"
        try:
            with open(path, "ab"):
                pass
        except (PermissionError, FileNotFoundError):
            # A unique mode-0700 directory also protects a log reopened by the CLI.
            with tempfile.TemporaryDirectory() as directory:
                with tempfile.NamedTemporaryFile(dir=directory) as private:
                    yield private, private.name, ()
        else:
            yield log, path, (log.fileno(),)


def run(
    agent: str,
    executable: str,
    cwd: str,
    prompt: str,
    mode: str,
    session: str,
    emit,
    stop: threading.Event,
    *,
    text_only=False,
    dispatch=False,
    model: str = "",
) -> str:
    """Return the public final response, emitting session, tool and message events."""
    if stop.is_set():
        raise RuntimeError("任务已停止。")
    if WINDOWS:
        path = Path(executable)
        if not (
            path.is_absolute()
            and path.suffix.lower() == ".exe"
            and path.is_file()
            and path.resolve().suffix.lower() == ".exe"
        ):
            raise RuntimeError("Windows 需要本机命令行工具的 .exe 完整路径，不支持脚本启动器。")
    args, payload = _command(
        agent, executable, prompt, mode, session, text_only=text_only, dispatch=dispatch, model=model
    )
    named_log = None
    try:
        # Windows cannot pass an anonymous fd by path. Use a unique file in
        # the user's temp directory, closed before launch for file sharing.
        if WINDOWS and agent == "agy":
            with tempfile.NamedTemporaryFile(prefix="loft-", suffix=".log", delete=False) as tmp:
                named_log = Path(tmp.name)
        diagnostics = _private_log() if agent == "agy" and not WINDOWS else nullcontext(
            (named_log, str(named_log) if named_log else "", ())
        )
        with diagnostics as (log, log_path, fds):
            if log_path:
                args[1:1] = ["--log-file", log_path]
            options = (
                {"creationflags": getattr(subprocess, "CREATE_NO_WINDOW", 0)}
                if WINDOWS
                else {"start_new_session": True, "pass_fds": fds}
            )
            if stop.is_set():
                raise RuntimeError("任务已停止。")
            proc = subprocess.Popen(
                args,
                cwd=cwd,
                bufsize=0,
                stdin=subprocess.PIPE,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                **options,
            )
            try:
                events = _Events(agent, emit, session, text_only)
                answer = _exchange(proc, payload, events, stop, log)
            except BaseException:
                with proc:
                    _terminate(proc)
                raise
            # Popen.__exit__ waits for the CLI, which can take tens of seconds
            # after its final success event. Hand off the pipes and waitpid.
            target = _reap_windows if WINDOWS else _reap_posix
            params = (proc, named_log) if WINDOWS else (proc,)
            reaper = threading.Thread(target=target, args=params, daemon=True, name="agent-reap")
            try:
                reaper.start()
            except RuntimeError:
                target(*params)
            named_log = None  # The reaper owns the log until the process exits.
            return answer
    except OSError as exc:
        raise RuntimeError("无法运行命令行工具，请检查程序路径、工作目录和权限。") from exc
    except (AttributeError, KeyError, TypeError, ValueError) as exc:
        raise RuntimeError("命令行工具的返回格式异常，请检查工具版本。") from exc
    finally:
        if named_log is not None:
            named_log.unlink(missing_ok=True)
