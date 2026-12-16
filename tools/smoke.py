"""Run the packaged backend twice, without opening a GUI or contacting agent CLIs."""

from http.client import HTTPConnection
import json
import os
from pathlib import Path
import socket
import subprocess
import sys
from tempfile import TemporaryDirectory
import time


def check(condition, message):
    if not condition:
        raise RuntimeError(message)


def verify_windows_runtime(root, port):
    # Check the process serving the port, not just that the embedded files exist.
    script = """
    $ErrorActionPreference = 'Stop'
    $server = Get-NetTCPConnection -LocalAddress 127.0.0.1 -LocalPort $env:RELAY_PORT -State Listen
    $binary = (Get-Process -Id $server.OwningProcess).Path
    if ($binary -ne $env:LOFT_EXPECTED_RUNTIME) { throw 'Wrong Python runtime' }
    """
    env = dict(os.environ, RELAY_PORT=str(port), LOFT_EXPECTED_RUNTIME=str(root / "runtime/python.exe"))
    subprocess.run(
        ["powershell.exe", "-NoProfile", "-NonInteractive", "-Command", script],
        env=env, timeout=30, check=True,
    )


def smoke(root, temp):
    host = "127.0.0.1"
    with socket.socket() as sock:
        sock.bind((host, 0))
        port = sock.getsockname()[1]

    workspace = temp / "空白 workspace"
    workspace.mkdir()
    env = {k: v for k, v in os.environ.items() if not k.startswith(("RELAY_", "PYTHON"))}
    env.update(RELAY_PORT=str(port), RELAY_DATA=str(temp / "data"), RELAY_WORKSPACE=str(workspace))
    for key in ("CODEX", "AGY", "CLAUDE"):
        env[f"RELAY_{key}_BIN"] = str(temp / "absent.exe")

    if sys.platform == "win32":
        check((root / "runtime/python.exe").is_file(), "Missing embedded Python")
        command = [os.environ["COMSPEC"], "/d", "/c", "Start.cmd", "--no-open"]
    else:
        script = root / "Contents/Resources/Backend/launch.py"
        command = ["/usr/bin/python3", "-B", "-E", "-s", str(script), "--no-open"]

    def launch():
        out = subprocess.check_output(command, cwd=root, env=env, stdin=subprocess.DEVNULL, timeout=25)
        check(out.strip() == f"http://{host}:{port}/".encode(), "Unexpected launcher output")

    def request(path, token=None):
        conn = HTTPConnection(host, port, timeout=3)
        try:
            if token:
                headers = {"Content-Type": "application/json", "X-Relay-Token": token}
                conn.request("POST", path, b"{}", headers)
            else:
                conn.request("GET", path)
            response = conn.getresponse()
            check(response.status == 200, f"{path} returned HTTP {response.status}")
            return response.read()
        finally:
            conn.close()

    launch()
    state = json.loads(request("/api/state"))
    # Never shut down an unrelated instance, even if another process won the port race.
    check(Path(state["workspace"]) == workspace, "Wrong workspace")
    token = state["token"]
    try:
        if sys.platform == "win32":
            verify_windows_runtime(root, port)
        check(state.get("version"), "Missing service version")
        check(state["tasks"] == [] and (temp / "data").is_dir(), "Expected a fresh task store")
        check(set(state["agents"]) == {"codex", "agy", "claude"}, "Missing agents")
        check(not any(a["path"] for a in state["agents"].values()), "Agent isolation failed")
        check(b"Agent Loft" in request("/"), "Missing home page")
        check(b"mountOffice" in request("/office.js"), "Missing office script")
        launch()
        check(json.loads(request("/api/state"))["token"] == token, "Service was not reused")
    finally:
        request("/api/shutdown", token)
    for _ in range(50):
        time.sleep(0.1)
        with socket.socket() as probe:
            probe.settimeout(1)
            if probe.connect_ex((host, port)) != 0:
                print("Packaged startup, assets, reuse and shutdown passed.")
                return
    raise RuntimeError("Service did not shut down")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit("Usage: python tools/smoke.py <Windows package directory or Agent Loft.app>")
    with TemporaryDirectory(prefix="agent-loft-smoke-") as folder:
        smoke(Path(sys.argv[1]).resolve(), Path(folder).resolve())
