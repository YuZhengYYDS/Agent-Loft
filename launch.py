"""Start the local service once and open its UI unless --no-open is set."""

from http.client import HTTPConnection, HTTPException
import json
import os
from pathlib import Path
import socket
import subprocess
import sys
import time

base = Path(__file__).resolve().parent


def ready(port, *, starting=False):
    # Windows can spend longer retrying a closed TCP port than the HTTP
    # timeout. Probe for an unused port once, before spawning the listener.
    if sys.platform == "win32" and not starting:
        with socket.socket() as probe:
            try:
                probe.bind(("127.0.0.1", port))
            except OSError:
                pass  # An existing listener must still pass the health check.
            else:
                return False
    con = HTTPConnection("127.0.0.1", port, timeout=0.5 if starting else 2)
    try:
        con.request("GET", "/health")
        res = con.getresponse()
        if res.status != 200 or json.loads(res.read(1024)) != {"name": "RelayDesk"}:
            raise ValueError()
        return True
    except ConnectionRefusedError:
        return False
    except (ValueError, OSError, HTTPException) as exc:
        if starting and isinstance(exc, socket.timeout):
            return False
        raise SystemExit("端口已被其他程序占用或服务无响应，请检查 RELAY_PORT。") from exc
    finally:
        con.close()


def spawn():
    env = {k: v for k, v in os.environ.items() if not k.startswith("CODEX_") or k == "CODEX_HOME"}
    if sys.platform == "win32":
        options = {"creationflags": subprocess.CREATE_NO_WINDOW | subprocess.CREATE_NEW_PROCESS_GROUP}
    else:
        options = {"start_new_session": True}
        env["PATH"] = os.pathsep.join(
            [
                str(Path.home() / ".local/bin"),
                "/opt/homebrew/bin",
                "/usr/local/bin",
                env.get("PATH", "/usr/bin:/bin"),
            ]
        )
    return subprocess.Popen(
        [sys.executable, "-B", str(base / "server.py")],
        cwd=base, env=env, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL, **options
    )


def open_window(url):
    if sys.platform == "win32":
        os.startfile(url)
    else:
        command = "/usr/bin/open" if sys.platform == "darwin" else "xdg-open"
        subprocess.run([command, url], check=True)


def main():
    if sys.platform == "win32" and sys.version_info < (3, 10):
        raise SystemExit("Agent Loft requires Python 3.10+ on Windows.")
    try:
        port = int(os.environ.get("RELAY_PORT", "47831"))
        if not 1 <= port <= 65535:
            raise ValueError()
    except ValueError:
        raise SystemExit("RELAY_PORT 需为 1 到 65535 之间的整数。")
    url = "http://127.0.0.1:%d/" % port
    if not ready(port):
        if os.environ.get("RELAY_WORKSPACE") and not Path(os.environ["RELAY_WORKSPACE"]).expanduser().is_dir():
            raise SystemExit("RELAY_WORKSPACE 需要指向已有的目录。")
        service = spawn()
        deadline = time.monotonic() + 10
        while True:
            time.sleep(0.1)
            if ready(port, starting=True):
                break
            if service.poll() is not None or time.monotonic() >= deadline:
                raise SystemExit('启动失败，请在项目目录运行 "' + sys.executable + '" -B server.py 检查错误。')
    print(url, flush=True)
    if "--no-open" not in sys.argv:
        try:
            open_window(url)
        except (OSError, subprocess.SubprocessError):
            raise SystemExit("服务已启动，请在浏览器中打开 " + url)


if __name__ == "__main__":
    main()
