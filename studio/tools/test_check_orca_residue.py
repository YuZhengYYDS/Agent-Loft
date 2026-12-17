"""Unit tests for check_orca_residue. Run: python3 -B -m unittest discover -s studio/tools -p 'test_*.py'"""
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
                         ("review", "main-text"))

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
            "::orca-visual{": "compat-id:protocol-literal",
            "engines.orca": "compat-id:plugin-sdk",
            "--orca-accent": "compat-id:plugin-sdk",
            "GNOME Orca screen reader at /usr/bin/orca": "compat-id:external-software",
            "orca.exe": "compat-id:platform-alias",
        }
        for text, category in cases.items():
            self.assertEqual(bucket(text), ("intended", category), text)

    def test_native_helpers(self):
        for name in ["orca-sidecar", "orca-terminal-host", "orca_history_swipe.node", "orcad-template"]:
            self.assertEqual(bucket(name, "filename"), ("intended", "kept-native:native-helper"), name)

    def test_mixed_text_is_not_hidden_by_allowlist(self):
        # An env var next to a visible brand word must still fail.
        self.assertEqual(bucket("Set ORCA_PORT before starting Orca", "renderer"), ("must-fix", "renderer-text"))

    def test_review_bucket(self):
        self.assertEqual(bucket("orca-profile-switcher", "renderer"), ("review", "renderer-identifier"))
        self.assertEqual(bucket("run orca serve on the host", "renderer"), ("review", "ui-orca-command"))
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
                     "[Orca: their message]"):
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
        code = ("function N(e){let t=e.match(/^Register\\s*(.*?)\\s+to use Orca from WSL\\.?$/i);"
                "if(t)return o(`auto.lib.cli.detail.registerForWsl`,`Register {{path}} to use Agent Loft from WSL.`)}")
        self.assertMustFix("app.asar/out/renderer/assets/AgentSkillSetupPanel-BiMOc-F1.js", "e.match(/x '" + code + "'")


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
