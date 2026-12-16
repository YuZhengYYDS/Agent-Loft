#!/usr/bin/env python3
"""Render the public office preview from web/office.js using headless Chromium.

Run python3 tools/render-office.py for Chinese or add --lang en for English.
Set CHROME to the browser executable if it is not on PATH. The Chinese
nameplates require a system font with Chinese glyphs.
"""

import argparse
import base64
import os
from pathlib import Path
import re
import shutil
from string import Template
import struct
import subprocess
import sys
import tempfile


ROOT = Path(__file__).resolve().parents[1]
LABELS = {
    "zh": dict(lang="zh-CN", codex="统筹中", agy="调研中", claude="编写中"),
    "en": dict(lang="en", codex="Planning", agy="Researching", claude="Coding"),
}

# Only the drawing code is loaded. No app state, service, or real agent is used.
FIXTURE = Template("""<!doctype html>
<html lang="$lang">
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self' 'unsafe-inline'">
<canvas></canvas>
<script src="office.js"></script>
<script>
  // Freeze the animation at the renderer's own reduced-motion frame.
  window.matchMedia = () => ({ matches: true })
  const canvas = document.querySelector('canvas')
  const office = window.mountOffice(canvas, () => {})
  office.update([
    { agent: 'codex', name: 'Codex', status: 'running', label: '$codex' },
    { agent: 'agy', name: 'Antigravity', status: 'running', label: '$agy' },
    { agent: 'claude', name: 'Claude Code', status: 'running', label: '$claude' }
  ])
  office.destroy()
  document.body.textContent = canvas.toDataURL('image/png')
</script>
</html>
""")


def browser():
    for command in (os.environ.get("CHROME"), "chromium", "chromium-browser", "google-chrome", "chrome"):
        if command and shutil.which(command):
            return command
    if sys.platform == "darwin":
        # Ask Launch Services so the app can live anywhere.
        for app in ("Google Chrome", "Chromium"):
            result = subprocess.run(
                ["osascript", "-e", f'POSIX path of (path to application "{app}")'],
                text=True, capture_output=True,
            )
            if result.returncode == 0:
                path = Path(result.stdout.strip()) / "Contents" / "MacOS" / app
                if path.is_file():
                    return str(path)
    raise SystemExit("Please set CHROME to a Chrome or Chromium executable.")


def render(lang="zh"):
    with tempfile.TemporaryDirectory() as directory:
        work = Path(directory)
        page = work / "office.html"
        page.write_text(FIXTURE.substitute(LABELS[lang]), encoding="utf-8")
        shutil.copyfile(ROOT / "web" / "office.js", work / "office.js")
        result = subprocess.run(
            [
                browser(),
                "--headless",
                "--disable-gpu",
                "--disable-background-networking",
                "--no-first-run",
                f"--user-data-dir={work / 'profile'}",
                "--dump-dom",
                page.as_uri(),
            ],
            capture_output=True, check=True, timeout=45,
        )
    match = re.search(rb"data:image/png;base64,([A-Za-z0-9+/=]+)", result.stdout)
    if not match:
        raise SystemExit("The office fixture failed to render. Check web/office.js.")
    png = base64.b64decode(match[1], validate=True)
    if png[12:16] != b"IHDR" or struct.unpack(">II", png[16:24]) != (1920, 1080):
        raise SystemExit("Expected a 1920 × 1080 canvas.")
    target = ROOT / "preview" / ("office.png" if lang == "zh" else f"office-{lang}.png")
    target.parent.mkdir(exist_ok=True)
    target.write_bytes(png)
    print(f"Rendered {target.relative_to(ROOT)} ({len(png):,} bytes)")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--lang", choices=LABELS, default="zh", help="Nameplate language (default: zh)")
    render(parser.parse_args().lang)
