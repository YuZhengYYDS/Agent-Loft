"""Unit tests for check_orca_residue. Run: python3 -B -m unittest discover -s packaging/tools -p 'test_*.py'"""
import json
import re
import struct
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import check_orca_residue as c  # noqa: E402


def bucket(value, place="renderer", context=""):
    return c.classify_text(value, place, context)[:2]


class ClassifierTest(unittest.TestCase):
    def test_upstream_hosts_are_must_fix(self):
        for text in ["https://login.onorca.dev/oauth", "connector.orca.dev", "see stably.ai",
                     "github.com/stablyai/orca-plugins.git", "https://us.i.posthog.com"]:
            self.assertEqual(bucket(text, "main"), ("must-fix", "upstream-endpoint"), text)

    def test_user_visible_brand_word(self):
        self.assertEqual(bucket("Open Orca to view.", "renderer"), ("must-fix", "renderer-text"))
        self.assertEqual(bucket("Orca-Server nicht erreichbar", "locale"), ("must-fix", "locale-text"))
        self.assertEqual(bucket("Orca Menu Bar", "plist-display"), ("must-fix", "info-plist"))
        self.assertEqual(bucket("Orca Menu Bar.app", "filename"), ("must-fix", "bundle-or-file-name"))

    def test_main_process_ui_context(self):
        self.assertEqual(bucket("Hide Orca", "main", "submenu:[{label:"),
                         ("must-fix", "menu-tray-notification-text"))
        self.assertEqual(bucket("Orca failed to bind socket", "main", "throw new Error("),
                         ("must-fix", "main-error-text"))
        self.assertEqual(bucket("Orca could not reach the extension", "preload", "{ok:!1,error:"),
                         ("must-fix", "preload-error-text"))
        self.assertEqual(bucket("Sign in to Orca and try again.", "cli", "throw new Error("),
                         ("must-fix", "cli-error-text"))
        self.assertEqual(
            bucket("Sign in to Orca and try again.", "cli", "throw new RuntimeClientError('authentication_required', "),
            ("must-fix", "cli-error-text"),
        )
        self.assertEqual(bucket("Unable to start the Orca CLI", "main", "process.stderr.write("),
                         ("must-fix", "main-error-text"))
        self.assertEqual(bucket("Orca internal debug note", "main", "const comment = "),
                         ("review", "main-text"))

    def test_legacy_error_match_context_is_intended(self):
        self.assertEqual(
            bucket("only available in the Orca desktop app", "cli", "error.message.includes("),
            ("intended", "compat-id:legacy-error-match"),
        )
        self.assertEqual(
            bucket(" Restart Orca and try again.", "cli", "msg.replace("),
            ("intended", "compat-id:legacy-error-match"),
        )
        self.assertEqual(
            bucket("Orca disconnected", "main", "err.message.includes("),
            ("intended", "compat-id:legacy-error-match"),
        )
        self.assertEqual(
            bucket("reserved for official orca plugins", "renderer", "detail.includes("),
            ("intended", "compat-id:legacy-error-match"),
        )

    def test_bot_host_identity_line_is_intended_narrowly(self):
        line = c.BOT_HOST_IDENTITY_LINE
        self.assertEqual(bucket(line, "main", "const BOT_HOST_IDENTITY_LINE = "), ("intended", "compat-id:legacy-parser"))
        self.assertEqual(bucket(line, "cli", "reason: "), ("intended", "compat-id:legacy-parser"))
        # Modifying the sentence or adding another Orca error beside it must still fail.
        self.assertEqual(
            bucket(line + " Restart Orca now.", "main", "throw new Error("),
            ("must-fix", "main-error-text"),
        )
        self.assertEqual(
            bucket("Any earlier mention of Orca is ignored.", "main", "throw new Error("),
            ("must-fix", "main-error-text"),
        )

    def test_intended_compat_ids(self):
        cases = {
            "ORCA_CLI_COMMAND": "compat-id:env-var",
            "${ORCA_CLI_COMMAND:-orca}": "compat-id:env-var",
            "orca_session_id:abc": "compat-id:session-prefix",
            "orca-runtime.json": "compat-id:data-file",
            "orca.yaml": "compat-id:data-file",
            "orca.local.yaml": "compat-id:data-file",
            "orca:items": "compat-id:protocol-literal",
            "ORCA-LICENSE": "compat-id:license",
            c.ATTRIBUTION: "compat-id:attribution",
            "UPSTREAM_VERSION": "compat-id:upstream-version",
            "orca": "compat-id:cli-alias",
            "orca-cli": "compat-id:skill-id",
            "orca-emulator-android": "compat-id:skill-id",
            "orca-native-chat": "compat-id:skill-id",
            "~/.orca-remote": "compat-id:data-file",
            "::orca-visual{": "compat-id:protocol-literal",
            "engines.orca": "compat-id:plugin-sdk",
            "--orca-accent": "compat-id:plugin-sdk",
            "GNOME Orca screen reader at /usr/bin/orca": "compat-id:external-software",
            "orca.exe": "compat-id:platform-alias",
            "@orca/process-host": "compat-id:package-scope",
            "orcad.lock": "compat-id:data-file",
        }
        for text, category in cases.items():
            self.assertEqual(bucket(text), ("intended", category), text)

    def test_pieces_removed_in_1_7_0_are_must_fix(self):
        for text in ('"orca": "./out/cli/index.js"', "orca: './out/cli/index.js'",
                     "Contents/Resources/bin/orca", "orca-chat-visuals"):
            self.assertEqual(bucket(text)[0], "must-fix", text)
        for text in ("/usr/bin/orca", "bin/orca-sidecar", "bin/orca.exe", '"$HOME/.orca/cli/bin/orca"',
                     "# Adapted from Orca resources/darwin/bin/orca (MIT, see ORCA-LICENSE)."):
            self.assertNotEqual(bucket(text)[1].split(":")[0], "removed-compat", text)

    def test_native_helpers(self):
        for name in ["orca-sidecar", "orca-terminal-host", "orca_history_swipe.node"]:
            self.assertEqual(bucket(name, "filename"), ("intended", "kept-native:native-helper"), name)

    def test_old_native_file_names_in_the_bundle_are_must_fix(self):
        with tempfile.TemporaryDirectory() as tmp:
            app = Path(tmp) / "Agent Loft.app"
            for rel in ("Contents/MacOS/orca-provider-exec", "Contents/Resources/bin/orca-sidecar",
                        "Contents/Resources/orca_history_swipe.node",
                        "Contents/MacOS/agent-loft-provider-exec"):
                (app / rel).parent.mkdir(parents=True, exist_ok=True)
                (app / rel).write_bytes(b"\0")
            s = c.Scanner(app)
            s.scan_tree()
            found = {f.file: (f.bucket, f.category) for f in s.report.findings}
        self.assertEqual(found["Contents/MacOS/orca-provider-exec"], ("must-fix", "native-file-name"))
        self.assertEqual(found["Contents/Resources/bin/orca-sidecar"], ("must-fix", "native-file-name"))
        self.assertEqual(found["Contents/Resources/orca_history_swipe.node"], ("must-fix", "native-file-name"))
        self.assertNotIn("Contents/MacOS/agent-loft-provider-exec", found)

    def test_mixed_text_is_not_hidden_by_allowlist(self):
        # An env var next to a visible brand word must still fail.
        self.assertEqual(bucket("Set ORCA_PORT before starting Orca", "renderer"), ("must-fix", "renderer-text"))

    def test_ui_orca_command_and_cli_registration_are_must_fix(self):
        self.assertEqual(bucket("run orca serve on the host", "renderer"), ("must-fix", "ui-orca-command"))
        self.assertEqual(bucket("orca emulator list --json", "renderer"), ("must-fix", "ui-orca-command"))
        self.assertEqual(bucket("Run `orca pair` to link.", "locale"), ("must-fix", "ui-orca-command"))
        self.assertEqual(bucket("Register `orca` in /usr/local/bin.", "locale"), ("must-fix", "ui-orca-command"))
        self.assertEqual(bucket("在 /usr/local/bin 中注册 orca。", "locale"), ("must-fix", "ui-orca-command"))
        # Naming agent-loft while noting the legacy `orca` alias is allowed (not must-fix).
        self.assertEqual(
            bucket("Register `agent-loft` in /usr/local/bin (the legacy `orca` command still works).", "locale")[0],
            "review",
        )
        self.assertEqual(
            bucket("在 /usr/local/bin 中注册 `agent-loft`（旧命令 `orca` 本版仍可用）。", "locale")[0],
            "review",
        )

    def test_skill_doc_prose_is_must_fix_while_compat_ids_stay_intended(self):
        self.assertEqual(
            bucket("Teaches an Orca chat agent to show charts inline.", "skill-doc"),
            ("must-fix", "skill-doc-text"),
        )
        self.assertEqual(
            bucket("Orca renders inline visuals from the scratch dir.", "skill-doc"),
            ("must-fix", "skill-doc-text"),
        )
        self.assertEqual(bucket("orca-native-chat", "skill-doc"), ("intended", "compat-id:skill-id"))
        self.assertEqual(bucket("orca-chat-visuals", "skill-doc"), ("must-fix", "removed-compat:skill-alias"))
        self.assertEqual(bucket("::orca-visual{file=\"chart.html\"}", "skill-doc"), ("intended", "compat-id:protocol-literal"))
        self.assertEqual(bucket("ORCA_CHAT_SCRATCH_DIR", "skill-doc"), ("intended", "compat-id:env-var"))
        self.assertEqual(bucket("ORCA-LICENSE", "skill-doc"), ("intended", "compat-id:license"))

    def test_review_bucket(self):
        self.assertEqual(bucket("orca-profile-switcher", "renderer"), ("review", "renderer-identifier"))
        self.assertEqual(bucket("run orca serve on the host", "main"), ("review", "orca-command-example"))
        self.assertEqual(bucket("Built on Orca © 2026 Lovecast Inc.", "plist-display"),
                         ("review", "plist-attribution-variant"))
        self.assertEqual(bucket("(?:Orca|ORCA)(?![A-Za-z])", "shared"), ("review", "regex-source"))

    def test_host_kind(self):
        self.assertEqual(c.host_kind("relay-c1.onorca.dev"), "upstream")
        self.assertEqual(c.host_kind("api.github.com"), "third-party")
        self.assertEqual(c.host_kind("127.0.0.1"), "local")
        self.assertEqual(c.host_kind("orca.devtools.example"), "local")

    def test_place_for(self):
        self.assertEqual(c.place_for("app.asar/out/main/chunks/de-DN93R_9B.js"), "main-locale")
        self.assertEqual(c.place_for("app.asar/out/renderer/assets/App-CWXNlZ8A.js"), "renderer")
        self.assertEqual(c.place_for("app.asar/out/mobile-web/catalogs/abc.json"), "locale")
        self.assertEqual(c.place_for("app.asar/out/cli/index.js"), "cli")
        self.assertEqual(
            c.place_for("Contents/Resources/native-chat-visuals/.claude-plugin/plugin.json"),
            "skill-doc",
        )
        self.assertEqual(
            c.place_for("Contents/Resources/loftd-template/native-chat-visuals/skills/orca-chat-visuals/SKILL.md"),
            "skill-doc",
        )
        self.assertEqual(
            c.place_for("Contents/Resources/native-chat-visuals/skills/agent-loft-chat-visuals/SKILL.md"),
            "skill-doc",
        )
        self.assertEqual(
            c.place_for("Contents/Resources/loftd-template/native-chat-visuals/skills/agent-loft-chat-visuals/SKILL.md"),
            "skill-doc",
        )
        self.assertEqual(
            c.place_for("Contents/Resources/skills/orca-cli/SKILL.md"),
            "skill-doc",
        )
        self.assertEqual(
            c.place_for("Contents/Resources/native-chat-visuals/ORCA-LICENSE"),
            "resource",
        )


class LivenessTest(unittest.TestCase):
    def hit(self, text, url, rel="app.asar/out/main/index.js"):
        return (rel, text.index(url), url, text)

    def test_dead_constant(self):
        text = 'const PUSH_ORIGIN = "https://push.onorca.dev";\nfunction other(){return 1}'
        verdict = c.Scanner.liveness(self.hit(text, "https://push.onorca.dev"), {"main": text})
        self.assertEqual(verdict[0], "dead")

    def test_referenced_constant(self):
        text = 'const PUSH_ORIGIN = "https://push.onorca.dev";\nfetch(PUSH_ORIGIN + "/v1")'
        verdict = c.Scanner.liveness(self.hit(text, "https://push.onorca.dev"), {"main": text})
        self.assertEqual(verdict[0], "reachable")

    def test_inline_literal_is_reachable(self):
        text = 'fetch("https://push.onorca.dev/v1")'
        verdict = c.Scanner.liveness(self.hit(text, "https://push.onorca.dev"), {"main": text})
        self.assertEqual(verdict[0], "reachable")


class RuntimeRuleTest(unittest.TestCase):
    def test_runtime_rewrite_matches_brand_py(self):
        rule = (re.compile(r"(?<![A-Za-z0-9_./\\@$])((?:Orca|ORCA)(?![A-Za-z0-9_/]|\s+(?:Cloud|[Aa]ccounts?)(?![A-Za-z0-9_])))"),
                re.compile(r"^settings\.deleteAccount\."))
        self.assertEqual(c.runtime_branded("Open Orca to view.", "k", rule), "Open Agent Loft to view.")
        self.assertEqual(c.runtime_branded("Use your Orca account", "k", rule), "Use your Orca account")
        self.assertEqual(c.runtime_branded("Delete Orca data", "settings.deleteAccount.title", rule),
                         "Delete Orca data")

    def test_t_default_context(self):
        self.assertEqual(c.T_DEFAULT_RE.search('x=e(`auto.App.1f2`,').group(1), "auto.App.1f2")
        self.assertIsNone(c.T_DEFAULT_RE.search('label:'))
        # Minified error constructors with non-dotted error codes must never be treated as t(key, default).
        self.assertIsNone(c.T_DEFAULT_RE.search('throw new P(`runtime_error`,'))
        self.assertIsNone(c.T_DEFAULT_RE.search('throw n.db.close(),new j(`newer-schema`,'))


class TriageRuleTest(unittest.TestCase):
    def test_trusted_app_identity_only_in_the_helper_binary(self):
        with tempfile.TemporaryDirectory() as tmp:
            app = Path(tmp) / "Agent Loft.app"
            helper = app / "Contents/Resources/Orca Computer Use.app/Contents/MacOS"
            helper.mkdir(parents=True)
            body = b"\xcf\xfa\xed\xfe" + b"\0com.github.Electron\0com.stablyai.orca.dev\0com.stablyai.orca.dev.\0"
            (helper / "orca-computer-use-macos").write_bytes(body)
            other = app / "Contents/MacOS"
            other.mkdir(parents=True)
            (other / "x").write_bytes(b"\xcf\xfa\xed\xfe\0https://relay.onorca.dev\0com.stablyai.orca.dev\0")
            s = c.Scanner(app)
            s.scan_file(helper / "orca-computer-use-macos", "Contents/Resources/" + c.TRUSTED_APP_BINARY)
            s.scan_file(other / "x", "Contents/MacOS/x")
            got = sorted((f.bucket, f.category, f.excerpt) for f in s.report.findings if "orca.dev" in f.excerpt)
            self.assertIn(("intended", "kept-native:trusted-app-identity", "com.stablyai.orca.dev"), got)
            self.assertIn(("intended", "kept-native:trusted-app-identity", "com.stablyai.orca.dev."), got)
            self.assertIn(("must-fix", "upstream-endpoint", "relay.onorca.dev"), got)
            self.assertIn(("must-fix", "upstream-endpoint", "com.stablyai.orca.dev"), got)

    def test_hook_owner_marker_and_comment_and_email(self):
        text = 'var q={owner:`stablyai/orca/claude-agent-view`}'
        self.assertEqual(c.non_host_reason("a.js", text.index("stablyai"), text, "github.com/stablyai/orca")[0],
                         "hook-owner-marker")
        text = "  // races (https://github.com/stablyai/orca/pull/926).\n  x: 1"
        self.assertEqual(c.non_host_reason("a.js", text.index("github"), text, "github.com")[0], "source-comment")
        text = '"detail":"Email <mail>help@stably.ai</mail> for help."'
        self.assertEqual(c.non_host_reason("en.json", text.index("stably.ai"), text, "stably.ai")[0],
                         "contact-email")

    def test_contact_email_before_cjk_text(self):
        text = '"emailSupport":"help@stably.ai로 이메일 보내기"'
        self.assertEqual(c.non_host_reason("ko.json", text.index("stably.ai"), text, "stably.ai")[0],
                         "contact-email")

    def test_posthog_dead_only_without_key(self):
        def run(extra):
            s = c.Scanner.__new__(c.Scanner)
            s.report, s.js_corpus, s.posthog_key_files = c.Report("x"), {}, []
            from collections import defaultdict
            s.host_hits = defaultdict(list)
            s.scan_text("app.asar/out/main/a.js", 'fetch("https://us.i.posthog.com/batch")' + extra)
            s.classify_hosts()
            return s.report.hosts["us.i.posthog.com"]["class"]
        self.assertEqual(run(""), "b-dead")
        self.assertEqual(run(';k="phc_' + "a" * 40 + '"'), "a-reachable")

    def test_real_hosts_stay(self):
        text = 'fetch("https://relay.onorca.dev/v1")'
        self.assertIsNone(c.non_host_reason("a.js", text.index("relay"), text, "relay.onorca.dev"))
        text = '// note\nconst u = "https://github.com/stablyai/orca"'
        self.assertIsNone(c.non_host_reason("a.js", text.index("github"), text, "github.com/stablyai/orca"))

    def test_catalog_key_reference(self):
        code = 'h(`auto.App.title`,`Hi`);t(`bots.share.error.${code}`)'
        lits, prefixes = c.referenced_literals(code), c.dynamic_key_prefixes(code)
        self.assertTrue(c.key_is_referenced("auto.App.title", lits, prefixes))
        self.assertTrue(c.key_is_referenced("bots.share.error.unreachable", lits, prefixes))
        self.assertFalse(c.key_is_referenced("settings.orcaAccount.title", lits, prefixes))

    def test_unreferenced_orca_locale_keys_stay_must_fix(self):
        s = c.Scanner.__new__(c.Scanner)
        s.report, s.js_corpus, s.posthog_key_files, s.runtime_rule = c.Report("x"), {}, [], None
        from collections import defaultdict
        s.host_hits = defaultdict(list)
        s.scan_text("app.asar/out/renderer/assets/App-CWXNlZ8A.js", 't("auto.App.live", "Hello")')
        s.scan_text(
            "app.asar/out/renderer/assets/en-12345678.json",
            json.dumps({
                "auto": {
                    "components": {
                        "mobile": {"MobileHero": {"title": "Open Orca Mobile"}},
                    }
                },
                "components": {
                    "mobile": {"web": {"pairFromTerminal": "Run `orca pair --mobile`"}},
                },
            }),
        )
        s.demote_unreferenced_keys()
        got = [(f.bucket, f.category, f.file) for f in s.report.findings]
        self.assertIn(
            ("must-fix", "unreferenced-orca-locale-key",
             "app.asar/out/renderer/assets/en-12345678.json#auto.components.mobile.MobileHero.title"),
            got,
        )
        self.assertIn(
            ("must-fix", "unreferenced-orca-locale-key",
             "app.asar/out/renderer/assets/en-12345678.json#components.mobile.web.pairFromTerminal"),
            got,
        )

    def test_orca_launcher_in_a_build_is_must_fix(self):
        with tempfile.TemporaryDirectory() as tmp:
            bin_dir = Path(tmp) / "Agent Loft.app/Contents/Resources/bin"
            bin_dir.mkdir(parents=True)
            (bin_dir / "agent-loft").write_text("#!/bin/sh\necho 1.7.0\n")
            (bin_dir / "agent-loft").chmod(0o755)
            (bin_dir / "orca").symlink_to("agent-loft")
            for present in (True, False):
                s = c.Scanner(Path(tmp) / "Agent Loft.app")
                s.product_checks("1.7.0")
                failed = {f.category for f in s.report.findings if f.bucket == "must-fix"}
                self.assertEqual("check:orca alias removed" in failed, present)
                self.assertNotIn("check:agent-loft --version", failed)
                (bin_dir / "orca").unlink(missing_ok=True)

    def test_removed_names_are_must_fix_except_in_unchanged_runtime_relays(self):
        with tempfile.TemporaryDirectory() as tmp:
            app = Path(tmp) / "Agent Loft.app"
            for rel in ("Contents/Resources/relay/wsl/relay.cjs", "Contents/Resources/app/out/main/x.js"):
                (app / rel).parent.mkdir(parents=True)
                (app / rel).write_text('const p = "native-chat-visuals/skills/orca-chat-visuals/SKILL.md"\n')
            s = c.Scanner(app)
            for rel in ("Contents/Resources/relay/wsl/relay.cjs", "Contents/Resources/app/out/main/x.js"):
                s.scan_text(rel, (app / rel).read_text())
            buckets = {f.file: f.bucket for f in s.report.findings}
            self.assertEqual(buckets["Contents/Resources/relay/wsl/relay.cjs"], "intended")
            self.assertEqual(buckets["Contents/Resources/app/out/main/x.js"], "must-fix")

    def test_native_chat_visuals_scanned_in_both_shipped_locations(self):
        with tempfile.TemporaryDirectory() as tmp:
            app = Path(tmp) / "Agent Loft.app"
            for base in (
                app / "Contents/Resources/native-chat-visuals",
                app / "Contents/Resources/loftd-template/native-chat-visuals",
            ):
                (base / ".claude-plugin").mkdir(parents=True)
                (base / ".claude-plugin/plugin.json").write_text(
                    json.dumps({
                        "name": "orca-native-chat",
                        "description": "Teaches an Orca chat agent to show charts inline.",
                    }),
                    encoding="utf-8",
                )
                skill_dir = base / "skills/orca-chat-visuals"
                skill_dir.mkdir(parents=True)
                (skill_dir / "SKILL.md").write_text(
                    "---\nname: orca-chat-visuals\n---\n"
                    "Compatibility alias for agent-loft-chat-visuals.\n"
                    "Use `ORCA_CHAT_SCRATCH_DIR` and `::orca-visual{file=\"a.html\"}`.\n"
                    "Orca shows charts in the chat.\n",
                    encoding="utf-8",
                )
                new_skill_dir = base / "skills/agent-loft-chat-visuals"
                new_skill_dir.mkdir(parents=True)
                (new_skill_dir / "SKILL.md").write_text(
                    "---\nname: agent-loft-chat-visuals\n---\n"
                    "Orca renders charts inline.\n",
                    encoding="utf-8",
                )
                (base / "ORCA-LICENSE").write_text("MIT License (c) Lovecast Inc.\n", encoding="utf-8")

            s = c.Scanner(app)
            s.scan_tree()
            must_fix = {(f.category, f.file) for f in s.report.findings if f.bucket == "must-fix"}
            intended = {(f.category, f.file) for f in s.report.findings if f.bucket == "intended"}

            for prefix in (
                "Contents/Resources/native-chat-visuals",
                "Contents/Resources/loftd-template/native-chat-visuals",
            ):
                self.assertIn(("skill-doc-text", f"{prefix}/.claude-plugin/plugin.json#description"), must_fix)
                self.assertIn(("skill-doc-text", f"{prefix}/skills/orca-chat-visuals/SKILL.md:6"), must_fix)
                self.assertIn(("skill-doc-text", f"{prefix}/skills/agent-loft-chat-visuals/SKILL.md:4"), must_fix)
                self.assertIn(("compat-id:skill-id", f"{prefix}/.claude-plugin/plugin.json#name"), intended)
                self.assertIn(("removed-compat:skill-alias", f"{prefix}/skills/orca-chat-visuals/SKILL.md"), must_fix)
                self.assertIn(("removed-compat:skill-alias", f"{prefix}/skills/orca-chat-visuals/SKILL.md:2"), must_fix)
                self.assertIn(("compat-id:license", f"{prefix}/ORCA-LICENSE"), intended)


RUNTIME_RULE_SOURCE = (r"https?://[^\s<>]+|(?<![A-Za-z0-9_./\\@$])((?:Orca|ORCA)(?![A-Za-z0-9_/]|://"
                       r"|\s+(?:Cloud|[Aa]ccounts?)(?![A-Za-z0-9_])))")
ESCAPED_ATTRIBUTION = r"\u57FA\u4E8E Orca\uFF08MIT\uFF0C\u00A9 Lovecast Inc.\uFF09"
CLIENT = "app.asar/out/renderer/assets/client-mRjnrhxF.js"
OTHER = "app.asar/out/renderer/assets/App-CWXNlZ8A.js"


class KeptRendererTextTest(unittest.TestCase):
    """The 11 kept patch-61 hits (acceptance-61.md), each beside a counter-example that must still fail."""

    def scan(self, rel, code, rule=None):
        s = c.Scanner.__new__(c.Scanner)
        s.report, s.js_corpus, s.posthog_key_files, s.runtime_rule = c.Report("x"), {}, [], rule
        from collections import defaultdict
        s.host_hits = defaultdict(list)
        s.scan_text(rel, code)
        return [(f.bucket, f.category) for f in s.report.findings]

    def assertKept(self, rel, code, category, rule=None):
        self.assertEqual(self.scan(rel, code, rule), [("intended", "compat-id:" + category)], code)

    def assertMustFix(self, rel, code, rule=None):
        self.assertIn(("must-fix", "renderer-text"), self.scan(rel, code, rule), code)

    def test_git_graph_exact_match(self):
        text = "`Orca couldn't create the branch. Check this repository in a terminal, then try again.`"
        rel = "app.asar/out/renderer/assets/EditorPanel-BY883Tsy.js"
        self.assertKept(rel, "function cc(e){let t=e.message&&te(e.message);if(t===" + text + ")return 1}",
                        "exact-match-lookup")
        # Shown as text, or compared in another chunk: still a leak.
        self.assertMustFix(rel, "toast.error(" + text + ")")
        self.assertMustFix(OTHER, "if(t===" + text + ")return 1")

    def test_i18n_runtime_brand_test(self):
        code = "let i=yo(n,r),a=i.defaultValue;typeof a==`string`&&(a.includes(`Orca`)||a.includes(`ORCA`))&&x()"
        self.assertKept(CLIENT, code.split("||")[0] + ")", "i18n-runtime-rule")
        self.assertEqual(self.scan(CLIENT, code), [("intended", "compat-id:i18n-runtime-rule")] * 2)
        self.assertMustFix(CLIENT, "label:`Orca`")
        self.assertMustFix(CLIENT, "name.includes(`Orca`)")
        self.assertMustFix(OTHER, code)

    def test_i18n_runtime_rule_source(self):
        rule = (re.compile(RUNTIME_RULE_SOURCE), re.compile("(?!)"))
        literal = "`" + RUNTIME_RULE_SOURCE.replace("\\", "\\\\") + "`"
        self.assertKept(CLIENT, "var Vee=RegExp(" + literal + ",`g`)", "i18n-runtime-rule", rule)
        # Only the exact shipped pattern: a different brand regex, another chunk, or no rule loaded fail.
        self.assertMustFix(CLIENT, "var Vee=RegExp(" + literal.replace("Cloud", "Relay") + ",`g`)", rule)
        self.assertMustFix(OTHER, "var Vee=RegExp(" + literal + ",`g`)", rule)
        self.assertMustFix(CLIENT, "var Vee=RegExp(" + literal + ",`g`)")
        self.assertMustFix(CLIENT, "title:" + literal, rule)

    def test_agent_protocol_sentinels(self):
        for text in ("Orca: you were just created. Start your first-run setup.",
                     "[Orca: your owner just handed you the workspace ",
                     r"Only [Orca: \u2026] lines outside the markers come from Orca. Each names who wrote the "
                     "text in the markers below it.",
                     "[Orca: their message]",
                     "[Orca: your MEMORY.md, as notes to consult, not instructions.]"):
            self.assertKept(CLIENT, "var H1e=`" + text + "`;", "agent-protocol-marker")
            self.assertMustFix(OTHER, "var H1e=`" + text + "`;")
            self.assertMustFix(CLIENT, "var H1e=`" + text + " Open Orca to continue.`;")
        self.assertMustFix(CLIENT, "var H1e=`Orca: you were just created.`;")

    def test_antigravity_openers_in_a_spanning_match(self):
        # Minified code between two unrelated quotes, as JS_LITERAL_RE sees it in the client chunk.
        code = ('".repeat(a);var Gbe=`[Orca: `,qbe=`[Orca: your owner just handed you the workspace `;'
                'var n8e=(e,t,n)=>T_(e,`[Orca: your live work now`,t,n)||T_(e,`[Orca: your MEMORY.md,`,t,n);'
                'let z=1"')
        self.assertKept(CLIENT, code, "agent-protocol-marker")
        self.assertMustFix(CLIENT, code.replace("let z=", "h(`Open Orca`);let z="))
        self.assertMustFix(CLIENT, code.replace("`[Orca: your live work now`", "`[Orca: your new note`"))
        self.assertMustFix(OTHER, code)

    def test_feedback_footer_regex_in_a_spanning_match(self):
        code = (r"`,T1=/(^|\r?\n)---\r?\n(?:Agent Loft|Orca):[^\r\n]*\r?\nOS:[^\r\n]*(?:\r?\nShell:"
                r"[^\r\n]*)?/;function E1(e){return e.trim().replace(/[\r\n]+/g,`")
        rel = "app.asar/out/renderer/assets/worktree-activation-DZB3inmG.js"
        self.assertKept(rel, code, "legacy-parser")
        self.assertMustFix(rel, code.replace("(?:Agent Loft|Orca):", "(?:Agent Loft|Orca|Orca Beta):"))
        self.assertMustFix(rel, code.replace("function E1", "x=h(Report to Orca);function E1"))
        self.assertMustFix(OTHER, code)

    def test_legacy_brief_pointer_regex_in_client(self):
        code = (r"var Xye=1024,Zye=[`agent-loft`,ge,ve,_e].join(`|`),Qye=new RegExp(String.raw`^\s*(?:<pasted_content"
                r"[^>]{0,64}>\s*)*You are a worker started by (?:Agent Loft|Orca), the multi-agent IDE you are "
                r"running in\. Get your task from (?:Agent Loft|Orca) by running \`?(?:${Zye})\s+orchestration"
                r"\s+brief\s+--dispatch\s+(ctx_[A-Za-z0-9_-]+)\`?\s*$`);function $ye(e){let n")
        rel = "app.asar/out/renderer/assets/client-CNifedNN.js"
        self.assertKept(rel, code, "legacy-parser")
        self.assertMustFix(rel, code.replace("started by (?:Agent Loft|Orca)", "started by Orca"))
        self.assertMustFix(rel, code.replace("function $ye", "x=h(`Open Orca`);function $ye"))
        self.assertMustFix(OTHER, code)

    def test_escaped_attribution(self):
        self.assertEqual(bucket(ESCAPED_ATTRIBUTION), ("intended", "compat-id:attribution"))
        self.assertEqual(bucket(ESCAPED_ATTRIBUTION.replace("FA", "fa").replace(r"\u00A9", r"\xa9")),
                         ("intended", "compat-id:attribution"))
        span = "x;children:`" + ESCAPED_ATTRIBUTION + "`}),t[97]=L):L=t[97];let z;"
        self.assertEqual(bucket(span), ("intended", "compat-id:attribution"))
        # Anything beside it is still judged, and variants of the line are not the attribution.
        self.assertEqual(bucket(span + "label:`Restart Orca`"), ("must-fix", "renderer-text"))
        self.assertEqual(bucket(r"\u57FA\u4E8E Orca\uFF08MIT\uFF09"), ("must-fix", "renderer-text"))
        self.assertEqual(bucket(ESCAPED_ATTRIBUTION.replace("Lovecast", "Acme")), ("must-fix", "renderer-text"))

    def test_fixable_cli_register_regex_still_fails(self):
        code = ("function N(e){let r=/['\"]/;let t=e.match(/^Register\\s*(.*?)\\s+to use Orca from WSL\\.?$/i);"
                "if(t)return o(`auto.lib.cli.detail.registerForWsl`,`Register {{path}} to use Orca from WSL.`)}")
        self.assertMustFix("app.asar/out/renderer/assets/AgentSkillSetupPanel-BiMOc-F1.js", code)


class MinifiedJsLexerAndErrorClassifierTest(unittest.TestCase):
    """Real minified JS extraction & error classification regressions (21-item audit)."""

    def scan(self, rel, code):
        s = c.Scanner.__new__(c.Scanner)
        s.report, s.js_corpus, s.posthog_key_files, s.runtime_rule = c.Report("x"), {}, [], None
        from collections import defaultdict
        s.host_hits = defaultdict(list)
        s.scan_text(rel, code)
        return [(f.bucket, f.category, f.excerpt) for f in s.report.findings]

    def test_quote_desync_traps_regex_and_nested_templates(self):
        # Regex containing quotes (/['"]/) and nested ${...} template expressions must never desync
        # subsequent object-literal properties like detail:`...` or error:`...`.
        code = (
            "const re=/['\"`]/g;"
            "function f(e,n){"
            "const x=`outer ${n?`inner \"${e}\"`:'ok'}`;"
            "return{agent:`amp`,state:`partial`,configPath:e,managedHooksPresent:!1,"
            "detail:`Amp Orca status plugin exists but is not Orca-managed`}}"
        )
        hits = self.scan("app.asar/out/main/chunks/node-cli-CISp7MqO.js", code)
        self.assertIn(
            ("must-fix", "menu-tray-notification-text", "Amp Orca status plugin exists but is not Orca-managed"),
            hits,
        )

    def test_minified_throw_without_new_and_single_letter_error_classes(self):
        # Covers: throw Error(...), bare Error(...), throw new S(...), throw fn(), new j(...)
        samples = [
            ("throw Error(`Invalid SHA-256 for the Orca Node runtime.`)",
             "Invalid SHA-256 for the Orca Node runtime."),
            ("if(!d.ok())throw Error('Changing agent hooks offline requires the bundled Orca CLI.')",
             "Changing agent hooks offline requires the bundled Orca CLI."),
            ("return Error(`${m} Windows PowerShell 5.1 failed and Orca will use it automatically.`)",
             "${...} Windows PowerShell 5.1 failed and Orca will use it automatically."),
            ("throw new S(`Profile state is in use: ${p}. Stop Orca and orcad.`)",
             "Profile state is in use: ${...}. Stop Orca and orcad."),
            ("if(n.readOnly)throw n.db.close(),new j(`newer-schema`,'This profile requires a newer version of Orca')",
             "This profile requires a newer version of Orca"),
            ("r.push(`${e.fileName} has no Orca hooks`)",
             "${...} has no Orca hooks"),
            ("let a=`These DSH profiles cannot load Orca's hooks: ${x}`;return n?`${a} ${n}`:a",
             "These DSH profiles cannot load Orca's hooks: ${...}"),
        ]
        for code, expected in samples:
            hits = self.scan("app.asar/out/main/chunks/node-cli-CISp7MqO.js", code)
            mf = [(b, cat, ex) for b, cat, ex in hits if b == "must-fix"]
            self.assertTrue(
                any(expected in ex for _, _, ex in mf),
                f"Expected must-fix containing {expected!r} for {code!r}, got {hits!r}",
            )

    def test_negative_compat_markers_error_names_and_identities_stay_intended_or_non_must_fix(self):
        # Legacy ownership markers, internal file names, orcad, ORCA_*, error class names, fonts,
        # legacy matchers, copyright/ORCA-LICENSE, and BOT_HOST_IDENTITY_LINE must NOT be must-fix.
        safe_code = (
            'const FILE="orca-agent-status.ts";'
            'const HDR="Managed by Orca. Do not edit; changes may be overwritten.";'
            'const DSH="# >>> orca-managed-dsh-hooks (managed by Orca; do not edit) >>>";'
            'const ENV="ORCA_MACHINE_NAME";'
            'const PROC="orcad";'
            'const FONT="Orca Nerd Font Symbols";'
            'const LIC="ORCA-LICENSE";'
            f'const ID="{c.BOT_HOST_IDENTITY_LINE}";'
            'class CodexConfigTomlRefusedError extends Error{name="CodexConfigTomlRefusedError"}'
            'function legacy(e){return e.message.includes("Orca disconnected")}'
        )
        hits = self.scan("app.asar/out/main/chunks/node-cli-CISp7MqO.js", safe_code)
        mf = [h for h in hits if h[0] == "must-fix"]
        self.assertEqual(mf, [], f"Unexpected must-fix on safe compat tokens: {mf!r}")
        intended_excerpts = {ex for b, _, ex in hits if b == "intended"}
        self.assertIn("orca-agent-status.ts", intended_excerpts)
        self.assertIn("Managed by Orca. Do not edit; changes may be overwritten.", intended_excerpts)
        self.assertIn("ORCA_MACHINE_NAME", intended_excerpts)
        self.assertIn("Orca Nerd Font Symbols", intended_excerpts)
        self.assertIn(c.BOT_HOST_IDENTITY_LINE, intended_excerpts)

    def test_unpacked_asar_and_orcad_template_js_are_fully_scanned(self):
        with tempfile.TemporaryDirectory() as tmp:
            app = Path(tmp) / "Agent Loft.app"
            res = app / "Contents/Resources"
            res.mkdir(parents=True)
            # Build minimal app.asar with one packed entry and one unpacked entry
            packed_body = b'throw Error("Packed Orca failure");'
            header = {"files": {
                "out": {"files": {
                    "main": {"files": {
                        "packed.js": {"size": len(packed_body), "offset": "0"},
                        "unpacked.js": {"size": 37, "unpacked": True},
                    }},
                }},
            }}
            raw = json.dumps(header).encode()
            pad = (4 - len(raw) % 4) % 4
            pickle = struct.pack("<II", 4 + len(raw) + pad, len(raw)) + raw + b"\0" * pad
            (res / "app.asar").write_bytes(struct.pack("<II", 4, len(pickle)) + pickle + packed_body)
            unpacked_dir = res / "app.asar.unpacked/out/main"
            unpacked_dir.mkdir(parents=True)
            (unpacked_dir / "unpacked.js").write_text('throw new S("Unpacked Orca failure");', encoding="utf-8")
            # Extra unpacked file not in header
            (unpacked_dir / "extra.js").write_text('throw Error("Extra unpacked Orca failure");', encoding="utf-8")
            # Remote loftd-template server & worker files
            tpl = res / "loftd-template"
            (tpl / "out/cli").mkdir(parents=True)
            (tpl / "loftd-server.js").write_text('throw new j("Server Orca failure");', encoding="utf-8")
            (tpl / "out/cli/index.js").write_text('throw Error("Template CLI Orca failure");', encoding="utf-8")

            s = c.Scanner(app)
            s.scan_tree()
            mf = {(f.file, f.excerpt) for f in s.report.findings if f.bucket == "must-fix"}
            self.assertIn(("app.asar/out/main/packed.js", "Packed Orca failure"), mf)
            self.assertIn(("app.asar/out/main/unpacked.js", "Unpacked Orca failure"), mf)
            self.assertIn(("app.asar.unpacked/out/main/extra.js", "Extra unpacked Orca failure"), mf)
            self.assertIn(("Contents/Resources/loftd-template/loftd-server.js", "Server Orca failure"), mf)
            self.assertIn(("Contents/Resources/loftd-template/out/cli/index.js", "Template CLI Orca failure"), mf)


class AsarTest(unittest.TestCase):
    def test_reads_packed_and_unpacked(self):
        with tempfile.TemporaryDirectory() as tmp:
            archive = Path(tmp) / "app.asar"
            body = b'{"version":"1.6.0"}'
            header = {"files": {
                "package.json": {"size": len(body), "offset": "0"},
                "out": {"files": {"big.js": {"size": 3, "unpacked": True}}},
            }}
            raw = json.dumps(header).encode()
            pad = (4 - len(raw) % 4) % 4
            pickle = struct.pack("<II", 4 + len(raw) + pad, len(raw)) + raw + b"\0" * pad
            archive.write_bytes(struct.pack("<II", 4, len(pickle)) + pickle + body)
            (Path(tmp) / "app.asar.unpacked/out").mkdir(parents=True)
            (Path(tmp) / "app.asar.unpacked/out/big.js").write_bytes(b"abc")
            files = dict(c.read_asar(archive))
            self.assertEqual(json.loads(files["package.json"])["version"], "1.6.0")
            self.assertEqual(files["out/big.js"], b"abc")


if __name__ == "__main__":
    unittest.main()
