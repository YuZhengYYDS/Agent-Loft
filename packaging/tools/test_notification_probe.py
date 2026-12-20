import plistlib
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import notification_probe as probe


class NotificationProbeTest(unittest.TestCase):
    APP = "com.yuzheng.agentloft.studio"

    def test_build_and_sign_with_bundle_id(self):
        with tempfile.TemporaryDirectory() as root, patch.object(probe.sp, "run") as run, \
                patch.object(probe, "verify") as verify:
            core = Path(root)
            target = core / probe.EXECUTABLE
            target.write_bytes(b"upstream")
            probe.install(core, core, self.APP)
            self.assertFalse(target.exists())
            build, sign = [call.args[0] for call in run.call_args_list]
            self.assertEqual(build[-4:], ["--bundle-id", self.APP, "--output", target])
            self.assertEqual(sign[-3:], ["--identifier", self.APP, target])
            verify.assert_called_once_with(target, self.APP)

    def test_each_slice_requires_matching_plist_and_signature(self):
        for mismatch in ("", "codesign", "otool"):
            def output(command, **kwargs):
                if command[0] == "lipo":
                    return "arm64 x86_64"
                identifier = ("com.stablyai.orca" if command[0] == mismatch and
                              "x86_64" in command else self.APP)
                if command[0] == "codesign":
                    return f"Identifier={identifier}\n"
                return plistlib.dumps({"CFBundleIdentifier": identifier})

            with self.subTest(mismatch=mismatch), patch.object(probe.sp, "run"), \
                    patch.object(probe.sp, "check_output", side_effect=output):
                if mismatch:
                    with self.assertRaises(ValueError):
                        probe.verify("fixture", self.APP)
                else:
                    probe.verify("fixture", self.APP)
