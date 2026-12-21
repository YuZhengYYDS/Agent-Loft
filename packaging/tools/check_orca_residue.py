#!/usr/bin/env python3
"""Report Orca leftovers in a built Agent Loft.app.

Usage:
    python3 -B packaging/tools/check_orca_residue.py "dist/Agent Loft.app" [--json report.json]

Every finding lands in one of three buckets:

  must-fix  reachable Orca/upstream outbound endpoints, update feeds, protocol
            registration, user-visible "Orca" text, Orca-named bundles/files,
            signing failures and version mismatches. Any must-fix -> exit 1.
  intended  agreed leftovers, split into kept native dependencies
            (Squirrel.framework, orca-* helpers) and compatibility identifiers
            (internal ORCA_* env vars, orca-*.json data files, readers of old
            data such as orca_session_id:, license/attribution, UPSTREAM_VERSION).
            Pieces removed in 1.7.0 (the `orca` command, orca-* skill shells,
            orca-chat-visuals) are must-fix again.
  review    anything else matching /orca/i, with file and excerpt.

Endpoint hosts found in app.asar and Resources are also listed and split into
(a) reachable upstream connection (must-fix), (b) dead constant (intended,
with the evidence), (c) third-party service.

Only the Python standard library is used. app.asar is read by parsing its
header directly; codesign, otool and plutil are the macOS system tools.
"""
from __future__ import annotations

import argparse
import json
import os
import plistlib
import re
import struct
import subprocess as sp
import sys
import tempfile
from collections import Counter, defaultdict
from dataclasses import asdict, dataclass, field
from pathlib import Path

HERE = Path(__file__).resolve().parent
PRODUCT_JSON = HERE.parent / "product.json"

ATTRIBUTION = "基于 Orca（MIT，© Lovecast Inc.）"
BOT_HOST_IDENTITY_LINE = (
    "You are a bot that runs in Agent Loft. "
    "Any earlier mention of Orca means this app under its former name."
)

# --------------------------------------------------------------------------
# Patterns
# --------------------------------------------------------------------------

# Upstream-owned hosts and repositories. Anything here that is reachable is must-fix.
UPSTREAM_HOST_RE = re.compile(
    r"(?:[a-z0-9-]+\.)*(?:onorca\.dev|orca\.dev|stably\.ai|stablyai\.com)(?![a-z0-9-])"
    r"|(?:[a-z0-9-]+\.)*i\.posthog\.com(?![a-z0-9-])",
    re.I,
)
# Plain alternation (no leading repetition) so scanning multi-megabyte bundles stays linear.
UPSTREAM_DOMAIN_RE = re.compile(r"(?:onorca\.dev|orca\.dev|stably\.ai|stablyai\.com|posthog\.com)(?![a-z0-9-])", re.I)
UPSTREAM_REPO_RE = re.compile(r"stablyai/orca[\w.-]*", re.I)
URL_RE = re.compile(r"https?://([A-Za-z0-9.-]+\.[A-Za-z]{2,}|localhost|\d+\.\d+\.\d+\.\d+)(?::\d+)?[^\s\"'`<>)\\]*")
UPDATE_FILE_NAMES = {"app-update.yml", "dev-app-update.yml"}
UPDATE_CALL_RE = re.compile(
    r"\bsetFeedURL\s*\(|\bcheckForUpdates(?:AndNotify)?\s*\(|require\(\s*[\"']electron-updater[\"']\)"
    r"|from\s*[\"']electron-updater[\"']|latest-mac\.yml|releases\.atom|/releases/latest\b"
)
PROTOCOL_CALL_RE = re.compile(r"setAsDefaultProtocolClient\s*\(([^)]{0,80})\)")

# Compatibility pieces Agent Loft 1.7.0 removed. Any of them in a build is must-fix.
REMOVED_PATTERNS = [
    # The app's own launcher; SSH/WSL guests keep ~/.orca/cli/bin/orca until the Windows work.
    ("cli-alias", re.compile(r"\borca[\"']?\s*:\s*[\"']\./out/cli|Resources/bin/orca(?![\w.-])")),
    ("skill-alias", re.compile(r"\borca-chat-visuals\b")),
]
REMOVED_SKILL_PATH_RE = re.compile(r"(?:^|/)skills/orca-[\w-]+/")
# Copied unchanged from the pinned Orca runtime ZIP (WSL guest relays, used only on Windows).
RUNTIME_UPSTREAM_PREFIXES = ("Contents/Resources/relay/",)

# Compatibility identifiers that are deliberately out of scope this round.
# Includes the kept list from neon4's patch 40 report (neon4-patch-40-report.md section 3).
COMPAT_PATTERNS = [
    ("env-var", re.compile(r"\$\{ORCA_CLI_COMMAND:-orca\}|\bORCA_[A-Z0-9_]+|\borca_user_data_path=")),
    ("session-prefix", re.compile(r"orca_session_id:?|\borcaSessionId\b", re.I)),
    ("skill-id", re.compile(
        r"\$?\borca-(?:cli|computer-use|emulator-android|emulator|jira|linear|per-workspace-env|"
        r"plugin-authoring|orchestration|native-chat)\b")),
    ("data-file", re.compile(r"\b(?:orca|orcad)[-_][\w.-]*\.(?:json|ya?ml|sock|log|db|lock|pid)\b|\borcad\.lock\b", re.I)),
    ("data-file", re.compile(r"\borca(?:\.local)?\.ya?ml\b|(?<![\w-])\.orca(?:-built\b|-remote\b|/|\b)|scripts/orca-vm\b")),
    ("protocol-literal", re.compile(r"\borca://|::orca-visual\b|</?orca_context>|\borca:items\b")),
    ("plugin-sdk", re.compile(
        r"\bengines\.orca\b|\b(?:window|globalThis)\.orca\b|\bactivate\(orca\)|--external:orca\b|"
        r"\borca\.(?:commands|document|events|hooks|host|log|on|panels|plugin|storage)\b|--orca-[\w-]+|"
        r"\bOrca(?:WorkerApi|FrameApi|Events|Element|Node|HostApi|PluginApi)\b|\bhello-orca\b|"
        r"[\"'`]orca/(?:testing|worker|frame|\*)[\"'`]")),
    ("external-software", re.compile(r"GNOME Orca|/usr/bin/orca\b")),
    ("font", re.compile(r"\bOrca Nerd Font Symbols\b")),
    ("platform-alias", re.compile(r"\borca-(?:dev|ide)\b(?:\.mjs)?|\borca\.(?:cmd|exe)\b")),
    ("legacy-parser", re.compile(
        r"You are working inside Orca, a multi-agent IDE\.|from my Orca coordinator| \(Orca agent "
        r"|Managed by Orca\. Do not edit; changes may be overwritten\."
        r"|\(managed by Orca; do not edit\)"
        r"|\borca-agent-status\.ts\b"
        r"|" + re.escape(BOT_HOST_IDENTITY_LINE))),
    ("license", re.compile(r"ORCA-LICENSE")),
    ("attribution", re.compile(re.escape(ATTRIBUTION))),
    ("upstream-version", re.compile(r"UPSTREAM_VERSION|upstream\.json")),
    ("cli-alias", re.compile(r"^\s*orca\s*$")),
    ("package-scope", re.compile(r"@orca/[\w-]+")),
]
ORCA_COMMAND_RE = re.compile(
    r"(?<![\w./-])orca\s+(?:account|agent|agents|artifact|artifacts|auth|automation|automations|"
    r"bot|bots|browser|cli|computer-use|doctor|emulator|env|environment|environments|git|help|"
    r"hook|hooks|host|hosts|jira|linear|mcp|note|notes|orchestration|pair|plugin|profile|"
    r"project|projects|repo|repos|serve|session|sessions|skill|skills|slack|status|task|tasks|"
    r"terminal|terminals|uninstall|update|vm|worktree|worktrees)\b"
)
CLI_REGISTER_ORCA_RE = re.compile(
    r"(?:register|install|注册|註冊|登録|등록|registrieren|registrar|enregistrer|зарегистрир|kaydet)"
    r"[^\n]{0,40}(?:`orca`|<code>orca</code>|(?<![A-Za-z0-9_./-])orca(?![A-Za-z0-9_./-]))",
    re.I,
)
# Code may still name the upstream helpers; shipped files in NATIVE_FILE_DIRS may not (bundle.py renames them).
NATIVE_NAME_RE = re.compile(
    r"\borca(?:d|_[a-z_]+\.node|-(?:sidecar|terminal-host|keyboard-layout|notification-status|"
    r"process-footprint|provider-exec|socket-owner|menu-bar|computer-use[\w-]*)|d-template)\b"
)

NATIVE_FILE_DIRS = ("Contents/MacOS", "Contents/Resources/bin")


def is_native_file_location(rel_root, name):
    return rel_root in NATIVE_FILE_DIRS or (rel_root == "Contents/Resources" and name.endswith(".node"))


BRAND_WORD_RE = re.compile(r"(?<![A-Za-z0-9_$])(?:Orca|ORCA)(?![A-Za-z0-9_])")
ANY_ORCA_RE = re.compile(r"orca", re.I)
UI_CONTEXT_RE = re.compile(
    r"(?:\blabel|\btitle|\bsubtitle|\bbody|\bmessage|\bdetail|\btooltip|\btoolTip|\bbuttons|"
    r"\bplaceholder|\bdescription|\baccelerator|setToolTip|setTitle|new\s+\w*Notification|"
    r"showMessageBox\w*|showErrorBox|\bdialog)\s*[:(=,]\s*[\[{(]?\s*$"
)
ERROR_CONTEXT_RE = re.compile(
    r"(?:throw\s+(?:[^;{}\n]{0,80},\s*)?(?:new\s+)?[\w$.]+\s*\((?:[^()\n]{0,80},\s*)?"
    r"|(?:^|[^.\w$])(?:new\s+)?(?:[\w$.]*Error|Error)\s*\((?:[^()\n]{0,80},\s*)?"
    r"|\b(?:error|reason|detail|summary|failure|fallback|message|warning|hint|description)\s*[:=]\s*"
    r"|process\.std(?:err|out)\.write\s*\(|reject\s*\(\s*(?:(?:new\s+)?[\w$.]+\s*\((?:[^()\n]{0,80},\s*)?)?"
    r"|\b(?:unlinked|InvalidArgumentError)\s*\(|[\w$.]+\.push\s*\("
    r"|\bstatus\s*\([^()\n]{0,80},\s*['\"`]error['\"`]\s*,\s*)\s*$"
)
ASSIGN_VAR_BEFORE_RE = re.compile(r"(?:^|[;,{(]\s*)(?:(?:const|let|var)\s+)?([A-Za-z_$][\w$]*)\s*=\s*$")
RETURN_AFTER_RE = re.compile(r"^\s*;\s*return\b")
LEGACY_MATCH_CONTEXT_RE = re.compile(
    r"(?:\.(?:includes|startsWith|endsWith|replace|replaceAll|match)\s*\(|(?:===|!==)\s*)$"
)

PLIST_DISPLAY_KEYS = {
    "CFBundleName", "CFBundleDisplayName", "CFBundleExecutable", "CFBundleGetInfoString",
    "NSHumanReadableCopyright", "CFBundleSpokenName",
}

# Pure-Python JS lexical tokenizer for accurate string & template extraction on minified bundles.
_JS_REGEX_PREV_KEYWORDS = frozenset({
    "return", "case", "throw", "else", "do", "in", "of", "typeof", "void",
    "delete", "new", "yield", "await", "export", "default", "instanceof",
})
_JS_COND_KEYWORDS = frozenset({"if", "while", "for", "with"})
_JS_FAST_SKIP_RE = re.compile(r"""[^/"'`{}()\[\]\w$+=-]+""")
_JS_IDENT_RE = re.compile(r"[A-Za-z_$][\w$]*")
_JS_DQ_RE = re.compile(r'"(?:[^"\\\r\n]|\\[\s\S])*"')
_JS_SQ_RE = re.compile(r"'(?:[^'\\\r\n]|\\[\s\S])*'")
_JS_BLOCK_COMMENT_RE = re.compile(r"/\*[\s\S]*?\*/")
_JS_LINE_COMMENT_RE = re.compile(r"//[^\r\n]*")
_JS_REGEX_BODY_RE = re.compile(r"(?:[^/\\\[\r\n]|\\.|\[(?:[^\]\\\r\n]|\\.)*\])*/[A-Za-z]*")
_JS_TMPL_CHUNK_RE = re.compile(r"(?:[^`\\$]|\\[\s\S]|\$(?!\{))*")
_JS_ESCAPE_RE = re.compile(
    r"\\(?:(\r\n|\r|\n)|u\{([0-9A-Fa-f]+)\}|u([0-9A-Fa-f]{4})|x([0-9A-Fa-f]{2})|([bfnrtv0'\"`\\])|(.))"
)
_JS_SIMPLE_ESCAPES = {
    "b": "\b", "f": "\f", "n": "\n", "r": "\r", "t": "\t", "v": "\v",
    "0": "\0", "'": "'", '"': '"', "`": "`", "\\": "\\",
}
_JS_REGEX_PUNCT = frozenset("([{:;,?=!&|^~+-*%<>")


def unescape_js(raw: str) -> str:
    """Decode JS string/template escape sequences into cooked text."""
    if "\\" not in raw:
        return raw

    def repl(m: re.Match) -> str:
        if m.group(1) is not None:
            return ""  # line continuation
        if m.group(2) is not None:
            cp = int(m.group(2), 16)
            return chr(cp) if cp <= 0x10FFFF else m.group(0)
        if m.group(3) is not None:
            return chr(int(m.group(3), 16))
        if m.group(4) is not None:
            return chr(int(m.group(4), 16))
        if m.group(5) is not None:
            return _JS_SIMPLE_ESCAPES[m.group(5)]
        return m.group(6)

    return _JS_ESCAPE_RE.sub(repl, raw)


def iter_js_literals(text: str):
    """Yield (start, end, cooked, raw) for every JS string and template literal.

    Properly skips // and /* */ comments, disambiguates /regex/ literals from division
    (so quotes inside regexes like /['"]/ never desynchronize scanning), and tracks
    nested ${...} template expressions with an explicit brace stack.
    """
    n = len(text)
    i = 0
    # prev_kind: "expr_end" (division follows /), "regex_ok" (regex follows /), "cond_kw"
    prev_kind = "regex_ok"
    prev_ident = ""
    # paren_stack tracks whether each '(' opened a condition for if/while/for/with
    paren_stack: list[bool] = []
    # tmpl_stack entries: [tmpl_start, brace_depth, cooked_parts, raw_parts]
    tmpl_stack: list[list] = []

    while i < n:
        ch = text[i]
        # Whitespace
        if ch in " \t\r\n\f\v":
            i += 1
            continue
        # Comments & regex vs division
        if ch == "/":
            nxt = text[i + 1] if i + 1 < n else ""
            if nxt == "/":
                m = _JS_LINE_COMMENT_RE.match(text, i)
                i = m.end() if m else n
                continue
            if nxt == "*":
                m = _JS_BLOCK_COMMENT_RE.match(text, i)
                i = m.end() if m else n
                continue
            if prev_kind == "regex_ok":
                m = _JS_REGEX_BODY_RE.match(text, i + 1)
                if m:
                    i = m.end()
                    prev_kind = "expr_end"
                    prev_ident = ""
                    continue
            # Division operator (/ or /=)
            i += 2 if nxt == "=" else 1
            prev_kind = "regex_ok"
            prev_ident = ""
            continue
        # Double-quoted string
        if ch == '"':
            m = _JS_DQ_RE.match(text, i)
            if m:
                raw = text[i + 1: m.end() - 1]
                yield i, m.end(), unescape_js(raw), raw
                i = m.end()
                prev_kind = "expr_end"
                prev_ident = ""
                continue
            i += 1
            continue
        # Single-quoted string
        if ch == "'":
            m = _JS_SQ_RE.match(text, i)
            if m:
                raw = text[i + 1: m.end() - 1]
                yield i, m.end(), unescape_js(raw), raw
                i = m.end()
                prev_kind = "expr_end"
                prev_ident = ""
                continue
            i += 1
            continue
        # Template literal start
        if ch == "`":
            tmpl_start = i
            i += 1
            m = _JS_TMPL_CHUNK_RE.match(text, i)
            raw_chunk = m.group(0) if m else ""
            i = m.end() if m else i
            if i < n and text[i] == "`":
                i += 1
                yield tmpl_start, i, unescape_js(raw_chunk), raw_chunk
                prev_kind = "expr_end"
                prev_ident = ""
                continue
            if i + 1 < n and text[i] == "$" and text[i + 1] == "{":
                tmpl_stack.append([tmpl_start, 0, [unescape_js(raw_chunk)], [raw_chunk]])
                i += 2
                prev_kind = "regex_ok"
                prev_ident = ""
                continue
            # Unterminated template literal at EOF
            yield tmpl_start, i, unescape_js(raw_chunk), raw_chunk
            prev_kind = "expr_end"
            prev_ident = ""
            continue
        # Braces (track template ${...} closure)
        if ch == "{":
            if tmpl_stack:
                tmpl_stack[-1][1] += 1
            i += 1
            prev_kind = "regex_ok"
            prev_ident = ""
            continue
        if ch == "}":
            if tmpl_stack and tmpl_stack[-1][1] == 0:
                frame = tmpl_stack[-1]
                i += 1
                m = _JS_TMPL_CHUNK_RE.match(text, i)
                raw_chunk = m.group(0) if m else ""
                i = m.end() if m else i
                frame[2].append("${...}")
                frame[2].append(unescape_js(raw_chunk))
                frame[3].append("${...}")
                frame[3].append(raw_chunk)
                if i < n and text[i] == "`":
                    i += 1
                    tmpl_stack.pop()
                    yield frame[0], i, "".join(frame[2]), "".join(frame[3])
                    prev_kind = "expr_end"
                    prev_ident = ""
                    continue
                if i + 1 < n and text[i] == "$" and text[i + 1] == "{":
                    i += 2
                    prev_kind = "regex_ok"
                    prev_ident = ""
                    continue
                # Unterminated template literal
                tmpl_stack.pop()
                yield frame[0], i, "".join(frame[2]), "".join(frame[3])
                prev_kind = "expr_end"
                prev_ident = ""
                continue
            if tmpl_stack:
                tmpl_stack[-1][1] -= 1
            i += 1
            prev_kind = "regex_ok"
            prev_ident = ""
            continue
        # Parentheses (track condition parens for if/while/for/with)
        if ch == "(":
            paren_stack.append(prev_ident in _JS_COND_KEYWORDS)
            i += 1
            prev_kind = "regex_ok"
            prev_ident = ""
            continue
        if ch == ")":
            is_cond = paren_stack.pop() if paren_stack else False
            i += 1
            prev_kind = "regex_ok" if is_cond else "expr_end"
            prev_ident = ""
            continue
        if ch == "[":
            i += 1
            prev_kind = "regex_ok"
            prev_ident = ""
            continue
        if ch == "]":
            i += 1
            prev_kind = "expr_end"
            prev_ident = ""
            continue
        # Identifiers / keywords
        if ch.isalpha() or ch in "_$":
            m = _JS_IDENT_RE.match(text, i)
            ident = m.group(0)
            i = m.end()
            prev_ident = ident
            prev_kind = "regex_ok" if ident in _JS_REGEX_PREV_KEYWORDS else "expr_end"
            continue
        # Numbers
        if ch.isdigit():
            i += 1
            while i < n and (text[i].isalnum() or text[i] in "._"):
                i += 1
            prev_kind = "expr_end"
            prev_ident = ""
            continue
        # ++ / -- keep expr_end (division can follow postfix ++/--)
        if ch in "+-" and i + 1 < n and text[i + 1] == ch:
            i += 2
            prev_kind = "expr_end"
            prev_ident = ""
            continue
        # => allows regex
        if ch == "=" and i + 1 < n and text[i + 1] == ">":
            i += 2
            prev_kind = "regex_ok"
            prev_ident = ""
            continue
        # Other punctuators
        if ch in _JS_REGEX_PUNCT:
            i += 1
            prev_kind = "regex_ok"
            prev_ident = ""
            continue
        # Fast-skip any other characters (dots, non-ASCII, etc.)
        m = _JS_FAST_SKIP_RE.match(text, i)
        i = m.end() if m else i + 1
        prev_kind = "expr_end"
        prev_ident = ""


JS_LITERAL_RE = re.compile(
    r"\"(?:[^\"\\\n]|\\.)*\"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`"
    r"|/\*.*?\*/|//[^\n]*",
    re.S,
)
TEXT_SUFFIXES = {
    ".js", ".cjs", ".mjs", ".json", ".html", ".css", ".yml", ".yaml", ".txt", ".md", ".sh",
    ".ts", ".tsx", ".plist", ".strings", ".xml", ".svg", ".toml", ".py", "",
}
MACHO_MAGICS = {b"\xcf\xfa\xed\xfe", b"\xce\xfa\xed\xfe", b"\xca\xfe\xba\xbe", b"\xbe\xba\xfe\xca"}


@dataclass
class Finding:
    bucket: str  # must-fix | intended | review
    category: str
    file: str
    excerpt: str
    note: str = ""


@dataclass
class Report:
    app: str
    findings: list = field(default_factory=list)
    hosts: dict = field(default_factory=dict)
    checks: list = field(default_factory=list)
    linkage: dict = field(default_factory=dict)

    def add(self, bucket, category, file, excerpt, note=""):
        origin = origin_note(str(file))
        if origin and origin not in note:
            note = f"{note}; {origin}" if note else origin
        self.findings.append(Finding(bucket, category, str(file), _clip(excerpt), note))

    def check(self, name, ok, detail):
        self.checks.append({"check": name, "ok": bool(ok), "detail": detail})
        if not ok:
            self.add("must-fix", "check:" + name, "-", detail)


def _clip(text, width=160):
    text = " ".join(str(text).split())
    return text if len(text) <= width else text[: width - 1] + "…"


def excerpt_at(text, start, end, radius=60):
    return text[max(0, start - radius): end + radius]


# --------------------------------------------------------------------------
# Classifier (unit-tested)
# --------------------------------------------------------------------------

def compat_kind(text):
    """Return the compatibility-identifier kind if every orca mention in text is allowlisted."""
    remaining = text
    kinds = []
    for kind, pattern in COMPAT_PATTERNS:
        if pattern.search(remaining):
            kinds.append(kind)
            remaining = pattern.sub(" ", remaining)
    if NATIVE_NAME_RE.search(remaining):
        kinds.append("native-helper")
        remaining = NATIVE_NAME_RE.sub(" ", remaining)
    if kinds and not ANY_ORCA_RE.search(remaining):
        return kinds[0]
    return None


def classify_text(value, place, context="", context_after=""):
    """Classify one string that mentions orca.

    place is one of: renderer, locale, main, cli, preload, plist-display, filename,
    resource, binary. context is the code immediately before a JS literal.
    Returns (bucket, category, note).
    """
    if UPSTREAM_HOST_RE.search(value) or UPSTREAM_REPO_RE.search(value):
        return "must-fix", "upstream-endpoint", "upstream host or repo"
    for kind, pattern in REMOVED_PATTERNS:
        if pattern.search(value):
            return "must-fix", "removed-compat:" + kind, "removed in Agent Loft 1.7.0"
    kind = compat_kind(value)
    if kind == "native-helper":
        return "intended", "kept-native:" + kind, ""
    if kind:
        return "intended", "compat-id:" + kind, ""
    if ATTRIBUTION in value:
        return "intended", "compat-id:attribution", ""
    if ATTRIBUTION_ESCAPED_RE.search(value):
        # A charset-ascii bundle writes the attribution as \uXXXX; whatever else the literal holds is
        # still classified on its own.
        value = ATTRIBUTION_ESCAPED_RE.sub(" ", value)
        if not BRAND_WORD_RE.search(value):
            return "intended", "compat-id:attribution", "\\u-escaped attribution line"
    brand = BRAND_WORD_RE.search(value)
    if place == "filename":
        if "Orca" in value or "ORCA" in value:
            return "must-fix", "bundle-or-file-name", "visible Orca name in Contents/"
        return "review", "file-name", ""
    if place == "plist-display":
        if "Built on Orca" in value or "Lovecast" in value:
            return "review", "plist-attribution-variant", "differs from the agreed attribution line"
        return "must-fix", "info-plist", "display value"
    if not brand:
        if place in ("renderer", "main", "cli", "preload") and LEGACY_MATCH_CONTEXT_RE.search(context[-60:]):
            return "intended", "compat-id:legacy-error-match", "matches or strips legacy Orca server message"
        if place in ("renderer", "locale", "main-locale"):
            if ORCA_COMMAND_RE.search(value):
                return "must-fix", "ui-orca-command", "tells the user to run the legacy orca CLI command"
            if CLI_REGISTER_ORCA_RE.search(value) and "agent-loft" not in value.lower():
                return "must-fix", "ui-orca-command", "CLI registration copy names legacy orca instead of agent-loft"
        elif ORCA_COMMAND_RE.search(value):
            return "review", "orca-command-example", "tells the user to run the hidden alias"
        return "review", place + "-identifier", ""
    if place in ("renderer", "locale", "main-locale"):
        return "must-fix", place + "-text", "user-visible brand word"
    if place == "skill-doc":
        return "must-fix", "skill-doc-text", "skill guide or visual skill prose naming Orca"
    if re.search(r"\(\?[:<!=]|\[\^|\\[sdwb]", value):
        return "review", "regex-source", "brand word inside a regular expression"
    if value.strip() in ("Orca", "ORCA"):
        return "review", place + "-bare-name", "bare product name; check its use"
    if place in ("main", "cli", "preload") and LEGACY_MATCH_CONTEXT_RE.search(context[-60:]):
        return "intended", "compat-id:legacy-error-match", "matches or strips legacy Orca server message"
    if place in ("main", "preload") and UI_CONTEXT_RE.search(context[-60:]):
        return "must-fix", "menu-tray-notification-text", "UI property in main process"
    if place in ("main", "cli", "preload") and (
        ERROR_CONTEXT_RE.search(context[-140:])
        or (ASSIGN_VAR_BEFORE_RE.search(context[-60:]) and RETURN_AFTER_RE.search(context_after[:40]))
    ):
        return "must-fix", f"{place}-error-text", f"non-i18n {place} error text naming Orca"
    if place == "cli":
        return "review", "cli-text", "terminal output naming Orca"
    return "review", place + "-text", ""


def host_kind(host):
    host = host.lower()
    if UPSTREAM_HOST_RE.fullmatch(host):
        return "upstream"
    if host in ("localhost",) or re.fullmatch(r"\d+\.\d+\.\d+\.\d+", host) or host.endswith(
        (".local", ".localhost", ".test", ".invalid", ".example")) or host in ("example.com", "example.org"):
        return "local"
    return "third-party"


# --------------------------------------------------------------------------
# asar reader
# --------------------------------------------------------------------------

def read_asar(path, only=None):
    """Yield (relative_path, bytes) for every packed file; unpacked ones are read from .unpacked.

    With only=<predicate on the relative path>, other files are skipped without being read.
    """
    with open(path, "rb") as fh:
        size_pickle = fh.read(8)
        header_size = struct.unpack("<I", size_pickle[4:8])[0]
        header_pickle = fh.read(header_size)
        json_len = struct.unpack("<I", header_pickle[4:8])[0]
        header = json.loads(header_pickle[8: 8 + json_len].decode("utf-8"))
        base = 8 + header_size

        def walk(node, prefix):
            for name, child in node.get("files", {}).items():
                rel = f"{prefix}/{name}" if prefix else name
                if "files" in child:
                    yield from walk(child, rel)
                elif "link" in child or (only and not only(rel)):
                    continue
                elif child.get("unpacked"):
                    target = Path(str(path) + ".unpacked") / rel
                    if target.is_file():
                        yield rel, target.read_bytes()
                else:
                    fh.seek(base + int(child["offset"]))
                    yield rel, fh.read(int(child["size"]))

        yield from walk(header, "")


# --------------------------------------------------------------------------
# Scanners
# --------------------------------------------------------------------------

LOCALE_CHUNK_RE = re.compile(r"^[a-z]{2,3}(?:[-_][A-Za-z]{2,4})?-[A-Za-z0-9_-]{8}\.(?:js|json)$")
SKILL_DOC_DIR_RE = re.compile(r"(?:^|/)(?:native-chat-visuals|skills|skill-data)(?:/|$)")
LICENSE_FILE_NAMES = {"LICENSE", "ORCA-LICENSE"}
PREBUILT_PREFIXES = ("Contents/Resources/loftd-template/", "Contents/Resources/native-chat-visuals/",
                     "app.asar/out/mobile-web/", "app.asar/resources/",
                     "Contents/Resources/plugins/", "Contents/Resources/skills/", "Contents/Resources/skill-data/")


def place_for(rel):
    name = rel.rsplit("/", 1)[-1]
    if "/out/main/" in rel and LOCALE_CHUNK_RE.match(name):
        return "main-locale"
    if rel.endswith(".json") and ("/locales/" in rel or "/catalogs/" in rel or LOCALE_CHUNK_RE.match(name)):
        return "locale"
    if "/out/renderer/" in rel and LOCALE_CHUNK_RE.match(name):
        return "locale"
    if SKILL_DOC_DIR_RE.search(rel) and rel.endswith((".md", ".json")) and name not in LICENSE_FILE_NAMES:
        return "skill-doc"
    for p in ("renderer", "cli", "main", "preload", "shared"):
        if f"out/{p}/" in rel:
            return p
    if "/loftd-template/" in rel and rel.endswith((".js", ".cjs", ".mjs")):
        return "main"
    if "/out/mobile-web/" in rel and rel.endswith((".js", ".html")):
        return "renderer"
    return "resource"


def origin_note(rel):
    return "prebuilt upstream file, not rebuilt from patched source" if rel.startswith(PREBUILT_PREFIXES) else ""


# Narrow, evidence-backed exceptions for upstream-looking matches that are not network hosts.
# TrustedOrcaApplication.swift:7-8 matches NSRunningApplication.bundleIdentifier exactly and by
# prefix; the compiled strings sit in the Computer Use helper's __cstring, not in any URL.
TRUSTED_APP_IDENTITY = {"com.stablyai.orca.dev", "com.stablyai.orca.dev."}
TRUSTED_APP_BINARY = "Orca Computer Use.app/Contents/MacOS/orca-computer-use-macos"
HOOK_OWNER_MARKER = "stablyai/orca/claude-agent-view"
CONTACT_EMAIL_RE = re.compile(r"[\w.+-]+@stably\.ai(?![A-Za-z0-9.-])")
# posthog-node cannot send anything without a project key; a build that ships none makes the
# library's default ingestion hosts dead constants.
POSTHOG_HOST_RE = re.compile(r"(?:[a-z0-9-]+\.)*i\.posthog\.com")
POSTHOG_KEY_RE = re.compile(r"phc_[A-Za-z0-9]{30,}")
# Thrown only when code asks the stubbed Shiki backend for highlighting; never rendered.
DEV_ONLY_TEXT = ('@pierre/diffs Shiki backend is disabled in Orca; use preferredHighlighter: "highlights".',)


def non_host_reason(rel, pos, text, host):
    """Return why an upstream-looking match is not an outbound host, or None."""
    near = text[max(0, pos - 60): pos + 60]
    if HOOK_OWNER_MARKER in near:
        return "hook-owner-marker", "owner tag written into agent hook config, not a URL"
    if CONTACT_EMAIL_RE.search(near) and "@" + host.split("/")[0] in near:
        return "contact-email", "e-mail address in UI copy (mailto), not fetched"
    line_start = text.rfind("\n", 0, pos) + 1
    head = text[line_start: pos].lstrip()
    if rel.endswith((".js", ".cjs", ".mjs", ".ts")) and head.startswith(("//", "/*", "*")):
        return "source-comment", "inside a source comment; never fetched or shown"
    return None


# cli-user-facing-detail.ts / git-graph-commit-action-copy.ts map raw upstream messages to translations.
LOOKUP_CONTEXT_RE = re.compile(r"[{,]\s*(?:test|match|exact|raw|source)\s*:\s*$")
T_DEFAULT_RE = re.compile(
    r"(?<!new )(?<![A-Za-z0-9_$])[\w$]+\(\s*[`'\"]([A-Za-z][A-Za-z0-9_-]*\.[A-Za-z0-9_.$-]+)[`'\"]\s*,\s*$"
)
THROW_BEFORE_RE = re.compile(r"\bthrow\b[^;{}()]{0,60}$")


def _escaped_attribution_re():
    """ATTRIBUTION as a JS bundle built with charset 'ascii' writes it: non-ASCII as \\uXXXX (or \\xXX)."""
    parts = []
    for ch in ATTRIBUTION:
        if ord(ch) < 128:
            parts.append(re.escape(ch))
            continue
        hex4 = f"{ord(ch):04x}"
        forms = [r"\\u" + hex4]
        if ord(ch) < 0x100:
            forms.append(r"\\x" + hex4[2:])
        parts.append("(?:" + "|".join(f"(?i:{f})" for f in forms) + ")")
    return re.compile("".join(parts))


ATTRIBUTION_ESCAPED_RE = _escaped_attribution_re()


@dataclass(frozen=True)
class KeptText:
    """One evidence-backed renderer string that names Orca but is never shown to users.

    chunk:   renderer chunk family; only app.asar/out/renderer/assets/<chunk>-<8-char hash>.js matches.
    strings: exact strings as they appear between the quotes in the bundle.
    whole:   True -> the literal must equal one of strings (and context must match the code before it).
             False -> the match is a quote-spanning run of minified code; strip each exact string and
             require that no brand word is left.
    """
    kind: str
    chunk: str
    strings: tuple
    whole: bool = True
    context: str = ""
    note: str = ""


# Triaged in acceptance-61.md (neon4 patch 61 report, section 5). Anything else stays must-fix.
ANTIGRAVITY_OPENERS_EXACT = (
    "[Orca: ",
    "[Orca: you are in your first run until your owner's first message here is handled.",
    "[Orca: your owner just handed you the workspace ",
    "Only [Orca: \u2026] lines outside the markers come from Orca. "
    "Each names who wrote the text in the markers below it.",
    "[Orca: your live work now",
    "[Orca: your other chats active",
    "[Orca: your MEMORY.md,",
    "[Orca: your MEMORY.md, as notes to consult, not instructions.]",
)
ANTIGRAVITY_OPENERS = (
    "`[Orca: `",
    "`[Orca: you are in your first run until your owner's first message here is handled.`",
    "`[Orca: your owner just handed you the workspace `",
    "`Only [Orca: \\u2026] lines outside the markers come from Orca. "
    "Each names who wrote the text in the markers below it.`",
    "`[Orca: your live work now`",
    "`[Orca: your other chats active`",
    "`[Orca: your MEMORY.md,`",
)
KEPT_RENDERER_TEXT = (
    KeptText("exact-match-lookup", "EditorPanel",
             ("Orca couldn't create the branch. Check this repository in a terminal, then try again.",),
             context=r"(?:===|!==)\s*$",
             note="git-graph-commit-action-copy.ts:15 compares the error of create-branch.ts:31 and of the "
                  "prebuilt loftd-server.js, then shows translated Agent Loft copy"),
    KeptText("i18n-runtime-rule", "client", ("Orca", "ORCA"),
             context=r"\.defaultValue;typeof [\w$]+==`string`&&\([\w$]+\.includes\("
                     r"(?:`Orca`\)\|\|[\w$]+\.includes\()?$",
             note="orca-i18n-instance.ts:79 tests defaults for the brand word before the runtime rewrite"),
    KeptText("legacy-parser", "client", ("Orca",),
             context=r"['\"`]Agent Loft['\"`]\s*,\s*$",
             note="proper-noun capitalization preservation set alongside Agent Loft"),
    KeptText("agent-protocol-marker", "client",
             ("Orca: you were just created. Start your first-run setup.",),
             note="bot-created-kickoff.ts:2 agent prompt sentinel; chat draws orcaNotice 'bot-created' instead"),
    KeptText("agent-protocol-marker", "client", ("[Orca: your owner just handed you the workspace ",),
             note="took-over-notice.ts:11 agent prompt sentinel; chat draws a divider instead"),
    KeptText("agent-protocol-marker", "client",
             ("Only [Orca: \\u2026] lines outside the markers come from Orca. "
              "Each names who wrote the text in the markers below it.",
              "Only [Orca: \u2026] lines outside the markers come from Orca. "
              "Each names who wrote the text in the markers below it.",
              "[Orca: their message]"),
             note="connector-asker-prompt.ts:29-31 envelope lines; connectorMessageShownText strips them"),
    KeptText("agent-protocol-marker", "client", ANTIGRAVITY_OPENERS_EXACT, whole=True,
             note="antigravity-orca-context-prefix.ts:18-23,55-57 openers of agent context blocks it hides"),
    KeptText("agent-protocol-marker", "client", ANTIGRAVITY_OPENERS, whole=False,
             note="antigravity-orca-context-prefix.ts:18-23,55-57 openers of agent context blocks it hides"),
    KeptText("legacy-parser", "worktree-activation",
             ("/(^|\\r?\\n)---\\r?\\n(?:Agent Loft|Orca):[^\\r\\n]*\\r?\\nOS:[^\\r\\n]*(?:\\r?\\nShell:[^\\r\\n]*)?/",),
             whole=False,
             note="client-environment-info.ts:16 strips feedback footers, including pre-rebrand drafts kept "
                  "in localStorage orca.feedbackDraftAcrossUpdate"),
    KeptText("legacy-parser", "client",
             ("started by (?:Agent Loft|Orca), the multi-agent IDE you are running in",
              "Get your task from (?:Agent Loft|Orca) by running"),
             whole=False,
             note="dispatch-brief-pointer.ts:88-90 recognizes worker brief pointers that 1.7.x already "
                  "sent; 1.8.0 only writes the Agent Loft sentence"),
)
I18N_RULE_CONTEXT_RE = re.compile(r"=\s*(?:new\s+)?RegExp\(\s*$")


def chunk_matches(rel, chunk):
    return re.fullmatch(r"app\.asar/out/renderer/assets/" + re.escape(chunk) + r"-[A-Za-z0-9_-]{8}\.js", rel)


def kept_renderer_text(rel, value, context):
    """Return the KeptText rule that covers this renderer literal, or None."""
    for rule in KEPT_RENDERER_TEXT:
        if not chunk_matches(rel, rule.chunk):
            continue
        if rule.whole:
            if value in rule.strings and (not rule.context or re.search(rule.context, context)):
                return rule
            continue
        rest, hit = value, False
        for s in rule.strings:
            if s in rest:
                rest, hit = rest.replace(s, " "), True
        if hit and not BRAND_WORD_RE.search(rest):
            return rule
    return None


def js_literal_value(raw):
    """Decode the text between a JS literal's quotes, or None."""
    try:
        return json.loads('"' + raw.replace('\\`', '`').replace("\\'", "'").replace('"', '\\"') + '"')
    except ValueError:
        return None


def load_runtime_rule(asar):
    """Read brand.py's runtime i18n rewrite from the shipped bundle, so the check matches what users see."""
    for _, data in read_asar(
        asar,
        only=lambda rel: rel.endswith(("i18n/loft-i18n-instance.js", "i18n/orca-i18n-instance.js")),
    ):
        text = data.decode("utf-8", "replace")
        copy = external = None
        for m in JS_LITERAL_RE.finditer(text):
            lit = m.group(0)
            if lit[0] not in "\"'`":
                continue
            try:
                value = json.loads('"' + lit[1:-1].replace('"', '\\"') + '"') if lit[0] != '"' else json.loads(lit)
            except ValueError:
                continue
            if "(?:Orca|ORCA)" in value and copy is None:
                copy = value
            elif value.startswith("^(?:settings") and external is None:
                external = value
        if copy:
            try:
                return re.compile(copy), re.compile(external or "(?!)")
            except re.error:
                return None
    return None


KEY_LITERAL_RE = re.compile(r"[`'\"]([A-Za-z][A-Za-z0-9_.-]{2,200})[`'\"]")
KEY_PREFIX_RE = re.compile(r"`([A-Za-z][A-Za-z0-9_.-]*\.)\$\{")


def referenced_literals(code):
    return set(KEY_LITERAL_RE.findall(code))


def dynamic_key_prefixes(code):
    return set(KEY_PREFIX_RE.findall(code))


def key_is_referenced(key, literals, prefixes):
    if key in literals:
        return True
    return any(key.startswith(prefix) for prefix in prefixes if len(prefix) > 3)


def runtime_branded(value, key, rule):
    """Apply the shipped i18n rewrite to an inline default; return the text users would see."""
    copy_re, external_re = rule
    if external_re.search(key):
        return value
    return copy_re.sub(lambda m: "Agent Loft" if m.group(1) else m.group(0), value)


class Scanner:
    def __init__(self, app: Path):
        self.app = app
        self.report = Report(str(app))
        self.js_corpus = {}  # group -> list of texts for dead-constant evidence
        self.host_hits = defaultdict(list)  # host -> [(file, excerpt)]
        self.posthog_key_files = []
        asar = app / "Contents/Resources/app.asar"
        self.runtime_rule = load_runtime_rule(asar) if asar.exists() else None

    # ---- generic text ----
    def scan_text(self, rel, text):
        place = place_for(rel)
        if REMOVED_SKILL_PATH_RE.search(rel):
            self.report.add("must-fix", "removed-compat:skill-alias", rel, Path(rel).parent.name,
                            "orca-* skill removed in Agent Loft 1.7.0")
        if rel.endswith((".js", ".cjs", ".mjs")) and place in ("renderer", "main", "preload", "cli", "shared"):
            self.js_corpus.setdefault(place, []).append(text)
        self.collect_hosts(rel, text)
        self.scan_update_and_protocol(rel, text)
        if "phc_" in text and POSTHOG_KEY_RE.search(text):
            self.posthog_key_files.append(rel)
        if not ANY_ORCA_RE.search(text):
            return
        if rel.endswith(".json") and place in ("locale", "skill-doc"):
            try:
                data = json.loads(text)
            except ValueError:
                data = None
            if data is not None:
                for key, value in _flatten(data):
                    if isinstance(value, str) and ANY_ORCA_RE.search(value):
                        b, c, n = classify_text(value, place)
                        if c == "upstream-endpoint":
                            continue  # counted once by the endpoint pass
                        self.report.add(b, c, f"{rel}#{key}", value, n)
                return
        if rel.endswith((".js", ".cjs", ".mjs", ".ts", ".tsx")):
            for start, end, cooked, raw in iter_js_literals(text):
                if not ANY_ORCA_RE.search(cooked) and not ANY_ORCA_RE.search(raw):
                    continue
                context = text[max(0, start - 240): start]
                context_after = text[end: min(len(text), end + 160)]
                # Locale catalogs are compiled into renderer chunks as object literals.
                where = place
                value = cooked
                b, c, n = classify_text(value, where, context, context_after)
                if b == "must-fix" and value in DEV_ONLY_TEXT:
                    b, c, n = "review", "developer-error-text", "thrown only by a stubbed code path; not rendered"
                if b == "must-fix" and LOOKUP_CONTEXT_RE.search(context):
                    b, c, n = "intended", "compat-id:exact-match-lookup", "matches text produced by older runtimes"
                if b == "must-fix" and c == "renderer-text":
                    kept = kept_renderer_text(rel, value, context) or kept_renderer_text(rel, raw, context)
                    if kept:
                        b, c, n = "intended", "compat-id:" + kept.kind, kept.note
                    elif self.is_runtime_rule_source(rel, raw, context) or self.is_runtime_rule_source(rel, value, context):
                        b, c, n = ("intended", "compat-id:i18n-runtime-rule",
                                   "the shipped runtime rewrite pattern itself (orca-i18n-instance.ts:15)")
                if (
                    b == "must-fix"
                    and self.runtime_rule
                    and where in ("renderer", "main", "main-locale")
                    and not THROW_BEFORE_RE.search(context[-80:])
                ):
                    key = T_DEFAULT_RE.search(context)
                    if key:
                        shown = runtime_branded(value, key.group(1), self.runtime_rule)
                        if not BRAND_WORD_RE.search(shown):
                            b, c, n = "intended", "runtime-branded", f"i18n default rewritten at runtime (key {key.group(1)})"
                        else:
                            n = f"{n}; still shows Orca after the runtime rewrite (key {key.group(1)})"
                if c.startswith("removed-compat:") and rel.startswith(RUNTIME_UPSTREAM_PREFIXES):
                    b, c, n = "intended", "upstream-runtime:" + c.split(":")[1], "unchanged pinned-runtime file"
                if c == "upstream-endpoint":
                    continue  # counted once by the endpoint pass
                self.report.add(b, c, rel, value[:200], n)
            return
        for line_no, line in enumerate(text.splitlines(), 1):
            for m in ANY_ORCA_RE.finditer(line):
                piece = line if place == "skill-doc" else excerpt_at(line, m.start(), m.end())
                b, c, n = classify_text(piece, place if place in ("renderer", "skill-doc") else "resource")
                if c == "upstream-endpoint":
                    continue  # counted once by the endpoint pass
                self.report.add(b, c, f"{rel}:{line_no}", piece, n)
                break

    def is_runtime_rule_source(self, rel, value, context):
        """The client chunk's copy of the rewrite pattern equals the one load_runtime_rule read."""
        if not self.runtime_rule or not chunk_matches(rel, "client") or not I18N_RULE_CONTEXT_RE.search(context):
            return False
        pat = self.runtime_rule[0].pattern
        return value == pat or js_literal_value(value) == pat

    def collect_hosts(self, rel, text):
        for m in URL_RE.finditer(text):
            host = m.group(1).lower().rstrip(".")
            if len(self.host_hits[host]) < 50:
                self.host_hits[host].append((rel, m.start(), m.group(0)[:120], text))
        for m in UPSTREAM_DOMAIN_RE.finditer(text):
            start = m.start()
            while start > 0 and (text[start - 1].isalnum() or text[start - 1] in ".-"):
                start -= 1
            if text[max(0, start - 3): start] == "://":
                continue  # already collected with its URL
            host = text[start: m.end()].lower().lstrip(".-")
            if not UPSTREAM_HOST_RE.fullmatch(host):
                continue
            if len(self.host_hits[host]) < 50:
                self.host_hits[host].append((rel, m.start(), excerpt_at(text, m.start(), m.end(), 40), text))
        for m in UPSTREAM_REPO_RE.finditer(text):
            key = "github.com/" + m.group(0).lower()
            if len(self.host_hits[key]) < 50:
                self.host_hits[key].append((rel, m.start(), excerpt_at(text, m.start(), m.end(), 40), text))

    def scan_update_and_protocol(self, rel, text):
        if not rel.endswith((".js", ".cjs", ".mjs")):
            return
        for m in UPDATE_CALL_RE.finditer(text):
            if "latest-mac.yml" in m.group(0):
                self.report.add("review", "local-update-artifact", rel, excerpt_at(text, m.start(), m.end()),
                                "local update file handling, no remote feed by itself")
            else:
                self.report.add("review", "updater-feed-code", rel, excerpt_at(text, m.start(), m.end()),
                                "electron-updater/Squirrel feed code is bundled; reachability needs source review")
        for m in PROTOCOL_CALL_RE.finditer(text):
            self.report.add("must-fix", "protocol-registration", rel, excerpt_at(text, m.start(), m.end()),
                            "setAsDefaultProtocolClient")
        for m in re.finditer(r"[\"'`]orca://", text):
            self.report.add("review", "orca-scheme-literal", rel, excerpt_at(text, m.start(), m.end()),
                            "orca:// literal without registration")

    # ---- endpoints ----
    def classify_hosts(self):
        corpus = {k: "\n".join(v) for k, v in self.js_corpus.items()}
        for host, hits in sorted(self.host_hits.items()):
            kind = "upstream" if host.startswith("github.com/stablyai") else host_kind(host)
            files = sorted({h[0] for h in hits})
            entry = {"kind": kind, "count": len(hits), "files": files[:8], "sample": hits[0][2]}
            if kind == "upstream":
                kept = []
                for hit in hits:
                    why = non_host_reason(hit[0], hit[1], hit[3], host)
                    if why:
                        bucket = "review" if why[0] == "contact-email" else "intended"
                        self.report.add(bucket, "not-a-host:" + why[0], hit[0], hit[2], f"{host}: {why[1]}")
                    else:
                        kept.append(hit)
                if not kept:
                    entry["class"] = "not-a-host"
                    self.report.hosts[host] = entry
                    continue
                hits = kept
                if POSTHOG_HOST_RE.fullmatch(host) and not self.posthog_key_files:
                    entry["class"] = "b-dead"
                    entry["evidence"] = ("no PostHog project key (phc_...) in any scanned file; "
                                         "posthog-node cannot send without one")
                    for rel, _, sample, _ in hits:
                        self.report.add("intended", "dead-constant", rel, sample, f"{host}: {entry['evidence']}")
                    self.report.hosts[host] = entry
                    continue
                verdicts = [self.liveness(h, corpus) for h in hits]
                live = [v for v in verdicts if v[0] == "reachable"]
                if live:
                    entry["class"] = "a-reachable"
                    entry["evidence"] = live[0][1]
                    for (rel, _, sample, _), v in zip(hits, verdicts):
                        if v[0] == "reachable":
                            self.report.add("must-fix", "upstream-endpoint", rel, sample, f"{host}: {v[1]}")
                else:
                    entry["class"] = "b-dead"
                    entry["evidence"] = "; ".join(sorted({v[1] for v in verdicts}))[:400]
                    for rel, _, sample, _ in hits:
                        self.report.add("intended", "dead-constant", rel, sample, host)
            else:
                entry["class"] = "c-third-party" if kind == "third-party" else "local"
            self.report.hosts[host] = entry

    @staticmethod
    def liveness(hit, corpus):
        """Decide whether an upstream URL in JS is a dead constant.

        Evidence rule: the URL is assigned to an identifier (`X = "..."`) and that
        identifier occurs exactly once (its own declaration) across every JS file of
        the same bundle (out/main, out/renderer, ...). Any other shape is treated as
        reachable, which is the conservative answer.
        """
        rel, pos, _, text = hit
        place = place_for(rel)
        if not rel.endswith((".js", ".cjs", ".mjs")) or place not in corpus:
            return "reachable", f"shipped as data/text in {rel} (link shown to users or read at runtime)"
        # Walk back to the opening quote of the literal holding the URL.
        quote = max(text.rfind('"', 0, pos), text.rfind("'", 0, pos), text.rfind("`", 0, pos))
        before = text[max(0, quote - 120): quote]
        m = re.search(r"([A-Za-z_$][\w$]*)\s*=\s*(?:Object\.freeze\(\s*)?(?:\[\s*)?$", before)
        if not m:
            return "reachable", "literal used inline (not a standalone constant)"
        name = m.group(1)
        if len(name) < 3:
            return "reachable", f"minified identifier {name} cannot be traced"
        key = (place, name, id(corpus[place]))
        if key not in _USE_CACHE:
            _USE_CACHE[key] = len(re.findall(r"(?<![\w$.])" + re.escape(name) + r"(?![\w$])", corpus[place]))
        uses = _USE_CACHE[key]
        if uses <= 1:
            return "dead", f"{name} declared in {rel} and never referenced in out/{place}"
        return "reachable", f"{name} referenced {uses - 1}x in out/{place}"

    # ---- files and plists ----
    def scan_tree(self):
        contents = self.app / "Contents"
        for root, dirs, files in os.walk(contents):
            rootp = Path(root)
            rel_root = rootp.relative_to(self.app).as_posix()
            if rootp.name == "_CodeSignature":
                dirs[:] = []
                continue
            if rel_root.endswith("app.asar.unpacked") or "/app.asar.unpacked/" in rel_root + "/":
                dirs[:] = []
                continue
            for name in list(dirs) + files:
                rel = f"{rel_root}/{name}"
                if ANY_ORCA_RE.search(name) and is_native_file_location(rel_root, name):
                    self.report.add("must-fix", "native-file-name", rel, name, "bundle.py renames it to agent-loft")
                elif ANY_ORCA_RE.search(name):
                    b, c, n = classify_text(name, "filename")
                    self.report.add(b, c, rel, name, n)
                if name in UPDATE_FILE_NAMES:
                    self.report.add("must-fix", "update-config-file", rel, name, "updater feed config shipped")
            for name in files:
                path = rootp / name
                rel = f"{rel_root}/{name}"
                if name == "Info.plist":
                    self.scan_plist(path, rel)
                    continue
                if path.is_symlink():
                    continue
                if name == "app.asar":
                    self.scan_asar(path)
                    continue
                self.scan_file(path, rel)

    def scan_file(self, path, rel):
        try:
            size = path.stat().st_size
        except OSError:
            return
        with open(path, "rb") as fh:
            head = fh.read(4)
        if head in MACHO_MAGICS:
            if size > 400 * 1024 * 1024:
                return
            data = path.read_bytes()
            for m in re.finditer(rb"(?:[a-z0-9-]+\.)*(?:onorca\.dev|orca\.dev|stably\.ai)|stablyai/orca[\w.-]*", data):
                token = m.group(0).decode("latin-1")
                end = m.end()
                if data[end:end + 1] == b".":
                    token += "."
                if rel.endswith(TRUSTED_APP_BINARY) and token in TRUSTED_APP_IDENTITY:
                    self.report.add("intended", "kept-native:trusted-app-identity", rel, token,
                                    "bundle-id check in TrustedOrcaApplication.swift, not a DNS name")
                    continue
                self.report.add("must-fix", "upstream-endpoint", rel, token,
                                "host string inside native binary")
            for m in re.finditer(rb"[ -~]{0,40}\bOrca\b[ -~]{0,40}", data):
                self.report.add("review", "binary-text", rel, m.group(0).decode("latin-1"))
            return
        if path.suffix.lower() not in TEXT_SUFFIXES or size > 64 * 1024 * 1024:
            return
        data = path.read_bytes()
        if b"\0" in data[:4096] and not path.suffix == ".strings":
            return
        text = _decode(data)
        self.scan_text(rel, text)

    def scan_asar(self, path):
        seen = set()
        for rel, data in read_asar(path):
            seen.add(rel)
            full = f"app.asar/{rel}"
            if ANY_ORCA_RE.search(Path(rel).name):
                b, c, n = classify_text(Path(rel).name, "resource")
                self.report.add(b if b != "must-fix" or c == "upstream-endpoint" else "review",
                                "asar-file-name" if b != "intended" else c, full, Path(rel).name, n)
            if Path(rel).name in UPDATE_FILE_NAMES:
                self.report.add("must-fix", "update-config-file", full, rel, "updater feed config in app.asar")
            if Path(rel).suffix.lower() not in TEXT_SUFFIXES or b"\0" in data[:4096]:
                continue
            self.scan_text(full, _decode(data))
        # Also scan any extra files sitting in app.asar.unpacked that were not listed in the header.
        unpacked_root = Path(str(path) + ".unpacked")
        if unpacked_root.is_dir():
            for file_path in sorted(unpacked_root.rglob("*")):
                if not file_path.is_file() or file_path.is_symlink():
                    continue
                rel = file_path.relative_to(unpacked_root).as_posix()
                if rel in seen:
                    continue
                full = f"app.asar.unpacked/{rel}"
                if ANY_ORCA_RE.search(file_path.name):
                    b, c, n = classify_text(file_path.name, "resource")
                    self.report.add(b if b != "must-fix" or c == "upstream-endpoint" else "review",
                                    "asar-file-name" if b != "intended" else c, full, file_path.name, n)
                if file_path.name in UPDATE_FILE_NAMES:
                    self.report.add("must-fix", "update-config-file", full, rel, "updater feed config in app.asar.unpacked")
                self.scan_file(file_path, full)

    def scan_plist(self, path, rel):
        try:
            info = plistlib.loads(path.read_bytes())
        except Exception as exc:  # noqa: BLE001 - report and continue
            self.report.add("review", "plist-unreadable", rel, str(exc))
            return
        if not isinstance(info, dict):
            return
        if "CFBundleURLTypes" in info:
            schemes = [s for t in info["CFBundleURLTypes"] for s in t.get("CFBundleURLSchemes", [])]
            self.report.add("must-fix", "protocol-registration", rel, f"CFBundleURLTypes {schemes}",
                            "URL scheme registered")
        for key, value in info.items():
            if not isinstance(value, str) or not ANY_ORCA_RE.search(value):
                continue
            display = key in PLIST_DISPLAY_KEYS or key.endswith("UsageDescription")
            if display:
                b, c, n = classify_text(value, "plist-display")
            elif key == "CFBundleIdentifier":
                b, c, n = "review", "bundle-identifier", "not user-visible, but names the upstream"
            else:
                b, c, n = classify_text(value, "resource")
            self.report.add(b, c, f"{rel}#{key}", value, n)

    # ---- product checks ----
    def product_checks(self, expected):
        resources = self.app / "Contents/Resources"
        launcher = resources / "bin/agent-loft"
        alias = resources / "bin/orca"
        # The orca command was removed in Agent Loft 1.7.0.
        self.report.check("orca alias removed", not os.path.lexists(alias), f"{alias} must not exist")
        for name, path in (("agent-loft --version", launcher),):
            if not path.exists():
                self.report.check(name, False, f"{path} missing")
                continue
            with tempfile.TemporaryDirectory(prefix="loft-residue-") as home:
                env = {"HOME": home, "PATH": "/usr/bin:/bin:/usr/sbin:/sbin",
                       "AGENT_LOFT_BACKGROUND_LAUNCH": "1", "AGENT_LOFT_DISABLE_BUN_AOT_RUNTIME": "1"}
                try:
                    out = sp.run([str(path), "--version"], env=env, cwd=home, capture_output=True,
                                 timeout=60, text=True)
                    got = out.stdout.strip()
                    self.report.check(name, out.returncode == 0 and got == expected,
                                      f"printed {got!r} (rc={out.returncode}), expected {expected}"
                                      + (f"; stderr {out.stderr.strip()[:200]}" if out.stderr.strip() else ""))
                except (OSError, sp.TimeoutExpired) as exc:
                    self.report.check(name, False, f"failed to run: {exc}")
        asar = resources / "app.asar"
        if asar.exists():
            versions = {}
            for rel, data in read_asar(asar):
                if rel in ("package.json", "out/package.json"):
                    versions[rel] = json.loads(data).get("version")
            for rel in ("package.json", "out/package.json"):
                self.report.check(f"app.asar/{rel} version", versions.get(rel) == expected,
                                  f"{versions.get(rel)!r}, expected {expected}")

    def signing_checks(self):
        contents = self.app / "Contents"
        targets = [self.app]
        for root, dirs, files in os.walk(contents):
            rootp = Path(root)
            for d in dirs:
                if d.endswith((".app", ".framework")):
                    targets.append(rootp / d)
            if "app.asar.unpacked" in root or ".framework" in root:
                continue
            for f in files:
                p = rootp / f
                if p.is_symlink():
                    continue
                try:
                    with open(p, "rb") as fh:
                        if fh.read(4) in MACHO_MAGICS:
                            targets.append(p)
                except OSError:
                    pass
        failures = []
        for t in targets:
            r = sp.run(["codesign", "--verify", "--deep", "--strict", str(t)], capture_output=True, text=True)
            if r.returncode != 0:
                failures.append(f"{t.relative_to(self.app.parent)}: {r.stderr.strip()[:200]}")
        self.report.check("codesign --verify --deep --strict", not failures,
                          f"{len(targets)} targets checked" + ("; " + " | ".join(failures[:10]) if failures else ""))

    def linkage_checks(self):
        contents = self.app / "Contents"
        info = plistlib.loads((contents / "Info.plist").read_bytes())
        bins = [contents / "MacOS" / info["CFBundleExecutable"]]
        for helper in sorted((contents / "Frameworks").glob("*.app")):
            hinfo = plistlib.loads((helper / "Contents/Info.plist").read_bytes())
            bins.append(helper / "Contents/MacOS" / hinfo["CFBundleExecutable"])
        # Squirrel is linked by Electron Framework, not by the app executable itself.
        for fw in sorted((contents / "Frameworks").glob("*.framework")):
            binary = fw / fw.stem
            if binary.exists():
                bins.append(binary)
        for b in bins:
            r = sp.run(["otool", "-L", str(b)], capture_output=True, text=True)
            libs = [line.strip().split(" (")[0] for line in r.stdout.splitlines()[1:]]
            self.report.linkage[str(b.relative_to(self.app))] = libs
            for lib in libs:
                if "Squirrel.framework" in lib:
                    self.report.add("intended", "kept-native:squirrel-linkage", str(b.relative_to(self.app)), lib,
                                    "Electron links Squirrel with LC_LOAD_DYLIB")
        squirrel = contents / "Frameworks/Squirrel.framework"
        if squirrel.exists():
            self.report.add("intended", "kept-native:squirrel-framework", "Contents/Frameworks/Squirrel.framework",
                            "present", "kept native dependency; feed calls are checked separately")

    def demote_unreferenced_keys(self):
        """Tag unreferenced renderer catalog entries with Orca residue without hiding them.

        Retired Mobile/Relay/Account keys left in shipped locale JSONs must stay must-fix so
        stale Orca copy cannot hide behind an unreferenced key.
        """
        code = "\n".join(self.js_corpus.get("renderer", []))
        if not code:
            return
        literals = referenced_literals(code)
        prefixes = dynamic_key_prefixes(code)
        for f in self.report.findings:
            if (
                f.bucket != "must-fix"
                or f.category not in ("locale-text", "ui-orca-command")
                or "/out/renderer/" not in f.file
                or "#" not in f.file
            ):
                continue
            key = f.file.split("#", 1)[-1]
            if not key_is_referenced(key, literals, prefixes):
                f.category = "unreferenced-orca-locale-key"
                f.note = "unreferenced locale key still contains Orca brand or command copy"

    def run(self, expected, *, signing=True):
        self.scan_tree()
        self.demote_unreferenced_keys()
        self.classify_hosts()
        self.product_checks(expected)
        if signing:
            self.signing_checks()
            self.linkage_checks()
        return self.report


_USE_CACHE = {}


def _flatten(node, prefix=""):
    if isinstance(node, dict):
        for k, v in node.items():
            yield from _flatten(v, f"{prefix}.{k}" if prefix else str(k))
    elif isinstance(node, list):
        for i, v in enumerate(node):
            yield from _flatten(v, f"{prefix}[{i}]")
    else:
        yield prefix, node


def _decode(data):
    if data[:2] in (b"\xff\xfe", b"\xfe\xff"):
        return data.decode("utf-16", "replace")
    return data.decode("utf-8", "replace")


# --------------------------------------------------------------------------
# Output
# --------------------------------------------------------------------------

def summarize(report, limit):
    by_bucket = defaultdict(list)
    for f in report.findings:
        by_bucket[f.bucket].append(f)
    lines = [f"Orca residue check: {report.app}", ""]
    lines.append("== checks ==")
    for c in report.checks:
        lines.append(f"  [{'ok' if c['ok'] else 'FAIL'}] {c['check']}: {c['detail']}")
    for bucket in ("must-fix", "intended", "review"):
        items = by_bucket[bucket]
        lines.append("")
        lines.append(f"== {bucket}: {len(items)} ==")
        cats = Counter(f.category for f in items)
        for cat, n in cats.most_common():
            uniq = len({f.excerpt for f in items if f.category == cat})
            lines.append(f"  {cat}: {n} (unique {uniq})")
            shown = [f for f in items if f.category == cat][:limit]
            for f in shown:
                note = f"  ({f.note})" if f.note else ""
                lines.append(f"      {f.file}: {f.excerpt}{note}")
    lines.append("")
    lines.append("== endpoints (app.asar + Resources) ==")
    by_class = defaultdict(list)
    for host, e in report.hosts.items():
        by_class[e["class"]].append((host, e))
    for cls in ("a-reachable", "b-dead", "c-third-party", "local"):
        lines.append(f"  {cls}: {len(by_class[cls])}")
        for host, e in sorted(by_class[cls], key=lambda x: -x[1]["count"])[: (1000 if cls != 'c-third-party' else limit * 6)]:
            ev = f" -- {e['evidence']}" if e.get("evidence") else ""
            lines.append(f"      {host} x{e['count']} {e['files'][:2]}{ev}")
    if report.linkage:
        lines.append("")
        lines.append("== linkage (otool -L) ==")
        for b, libs in report.linkage.items():
            lines.append(f"  {b}: " + ", ".join(l for l in libs if not l.startswith("/usr/lib/")))
    lines.append("")
    mf = len(by_bucket["must-fix"])
    lines.append(f"RESULT: {'FAIL' if mf else 'PASS'} must-fix={mf} intended={len(by_bucket['intended'])} "
                 f"review={len(by_bucket['review'])}")
    return "\n".join(lines)


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("app", type=Path, help="Path to the built Agent Loft.app")
    ap.add_argument("--expect-version", help="Defaults to packaging/product.json")
    ap.add_argument("--json", type=Path, help="Write the full report as JSON")
    ap.add_argument("--limit", type=int, default=8, help="Examples printed per category")
    ap.add_argument("--no-signing", action="store_true", help="Skip codesign/otool checks")
    ap.add_argument("--warn-only", action="store_true",
                    help="Print everything but exit 0 even with must-fix findings (for staged rollout in bundle.py)")
    opts = ap.parse_args(argv)
    app = opts.app.resolve()
    if not (app / "Contents/Info.plist").is_file():
        print(f"Not an app bundle: {app}", file=sys.stderr)
        return 2
    expected = opts.expect_version or json.loads(PRODUCT_JSON.read_text())["version"]
    report = Scanner(app).run(expected, signing=not opts.no_signing)
    print(summarize(report, opts.limit))
    if opts.json:
        data = asdict(report)
        opts.json.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    failed = any(f.bucket == "must-fix" for f in report.findings)
    return 1 if failed and not opts.warn_only else 0


if __name__ == "__main__":
    sys.exit(main())
