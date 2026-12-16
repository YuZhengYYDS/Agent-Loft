"""Read model choices from the installed CLIs without starting a user turn."""

import json
import subprocess
import sys
import tempfile

from runner import validate_model


def _entries(agent, output):
    if agent == "codex":
        catalog = json.loads(output)
        rows = catalog.get("models") if isinstance(catalog, dict) else catalog
        if isinstance(rows, list):
            for row in rows:
                if isinstance(row, dict) and row.get("visibility", "list") == "list":
                    yield row.get("slug"), row.get("display_name")
    elif agent == "agy":
        for line in output.splitlines():
            key, separator, label = line.partition("\t")
            if separator:
                yield key, label
    elif agent == "claude":
        # The control response can include account metadata. Keep only model identifiers and labels.
        for line in output.splitlines():
            try:
                packet = json.loads(line)
            except ValueError:
                continue
            if not isinstance(packet, dict) or packet.get("type") != "control_response":
                continue
            reply = packet.get("response")
            if not isinstance(reply, dict) or reply.get("request_id") != "models" or reply.get("subtype") != "success":
                continue
            body = reply.get("response")
            if isinstance(body, dict) and isinstance(body.get("models"), list):
                for row in body["models"]:
                    if isinstance(row, dict) and row.get("value") != "default":
                        yield row.get("resolvedModel") or row.get("value"), row.get("displayName")


def parse(agent, output):
    choices = {}
    for raw, label in _entries(agent, output):
        try:
            key = validate_model(raw)
        except ValueError:
            continue
        if not key or key in choices:
            continue
        label = label.strip() if isinstance(label, str) else ""
        if not label or not label.isprintable() or len(label) > 160:
            label = key
        choices[key] = dict(id=key, label=label)
        if len(choices) >= 256:
            break
    return list(choices.values())


def discover(agent, executable):
    args = {
        "codex": ["debug", "models"],
        "agy": ["models"],
        "claude": [
            "--print", "--verbose", "--input-format", "stream-json", "--output-format", "stream-json",
            "--no-session-persistence", "--restricted", "--strict-mcp-config", "--disable-slash-commands",
            "--permission-prompts", "none", "--tools", "",
        ],
    }[agent]
    payload = b''
    if agent == "claude":
        payload = b'{"type":"control_request","request_id":"models","request":{"subtype":"initialize"}}\n'
    try:
        with tempfile.TemporaryDirectory(prefix="loft-models-") as cwd:
            result = subprocess.run(
                [executable, *args], cwd=cwd, input=payload, timeout=15,
                stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, check=True,
                creationflags=subprocess.CREATE_NO_WINDOW if sys.platform == "win32" else 0,
            )
        return parse(agent, result.stdout.decode("utf-8", "replace"))
    except (OSError, ValueError, subprocess.SubprocessError, RecursionError):
        # Offline, missing subcommand or incompatible protocol. Manual IDs remain usable.
        return []
