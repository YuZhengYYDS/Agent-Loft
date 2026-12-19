"""Build Agent Loft's two native macOS helper apps from the patched .loft-core sources.

The upstream release ZIP ships "Orca Menu Bar.app" and "Orca Computer Use.app", signed by
Lovecast LLC. 70-native-helpers.patch renames them and moves the Computer Use
peer allowlist to Agent Loft's own bundle ids. This script compiles both helpers with the local
Swift toolchain, writes their Info.plists, signs them ad hoc inside-out with the same (empty)
entitlements and hardened-runtime flag as upstream's release signing, verifies them and writes
them to a new output folder:

    python3 -B packaging/tools/build_native_helpers.py --output /tmp/helpers [--test] [--universal] [--identity NAME]

Pass --test to run the Computer Use Swift unit tests first. Without Xcode (Command Line Tools
only), XCTest is not installed, so the tests run against a small XCTest-compatible shim.
"""
import json
import platform
import plistlib
import re
import shutil
import subprocess as sp
import sys
import tempfile
from argparse import ArgumentParser
from hashlib import sha256
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PRODUCT_VERSION = json.loads((ROOT / "packaging/product.json").read_text())["version"]
MIN_MACOS = "13.4"
NAME = "Agent Loft"
APP_IDS = ("com.yuzheng.agentloft.studio", "com.yuzheng.agentloft.studio.trial")
MENU_BAR = {
    "app": f"{NAME} Menu Bar.app",
    "name": f"{NAME} Menu Bar",
    "executable": "agent-loft-menu-bar",
    "bundle_id": "com.yuzheng.agentloft.studio.menu-bar",
}
COMPUTER_USE = {
    "app": f"{NAME} Computer Use.app",
    "name": f"{NAME} Computer Use",
    "executable": "agent-loft-computer-use",
    "bundle_id": "com.yuzheng.agentloft.studio.computer-use",
}
# Upstream resources/build/entitlements.computer-use.mac.plist is an empty dict, and the menu bar
# helper is signed without entitlements. Hardened runtime matches upstream's release flags
# (flags=0x10000(runtime)) and keeps DYLD_* injection out of the helper that holds TCC grants.
EMPTY_ENTITLEMENTS = plistlib.dumps({})
UPSTREAM_TEAM = "6CX3WHS9HZ"


def run(*args, **kwargs):
    print("+", " ".join(str(a) for a in args), flush=True)
    return sp.run([str(a) for a in args], check=True, **kwargs)


def require(ok, explanation):
    if not ok:
        raise SystemExit(explanation)


def triples(universal):
    if universal:
        return ["arm64-apple-macosx", "x86_64-apple-macosx"]
    return ["arm64-apple-macosx" if platform.machine() == "arm64" else "x86_64-apple-macosx"]


def check_patched(core):
    trusted = core / "native/computer-use-macos/Sources/OrcaComputerUseMacOSCore/TrustedOrcaApplication.swift"
    package = core / "native/computer-use-macos/Package.swift"
    menu = core / "native/menu-bar-macos/main.swift"
    for path in (trusted, package, menu):
        require(path.is_file(), f"Missing helper source {path}. Prepare .loft-core with packaging/build.py --prepare-only.")
    text = trusted.read_text()
    require(all(f'"{app_id}"' in text for app_id in APP_IDS) and "stablyai" not in text,
            "TrustedOrcaApplication.swift is not patched; the source tree lacks 70-native-helpers.patch")
    require(f'name: "{COMPUTER_USE["executable"]}"' in package.read_text(),
            "Package.swift still names the upstream executable; apply 70-native-helpers.patch")


def lipo(outputs, destination):
    destination.parent.mkdir(parents=True, exist_ok=True)
    if len(outputs) == 1:
        shutil.copy2(outputs[0], destination)
    else:
        run("lipo", "-create", *outputs, "-output", destination)
    run("strip", "-x", destination)
    destination.chmod(0o755)


def build_computer_use_binary(core, scratch, universal, destination):
    package = core / "native/computer-use-macos"
    manifest = (package / "Package.swift").read_text()
    require(f'.macOS("{MIN_MACOS}")' in manifest, f"Package.swift platform must stay .macOS(\"{MIN_MACOS}\")")
    outputs = []
    for triple in triples(universal):
        # A scratch path keeps build products out of the prepared source tree.
        run("swift", "build", "-c", "release", "--package-path", package, "--scratch-path", scratch,
            "--triple", triple, "--build-system", "native", "--product", COMPUTER_USE["executable"])
        outputs.append(scratch / triple / "release" / COMPUTER_USE["executable"])
    lipo(outputs, destination)


def build_menu_bar_binary(core, scratch, universal, destination):
    source = core / "native/menu-bar-macos/main.swift"
    require("stablyai" not in source.read_text(), "menu-bar-macos/main.swift is not patched")
    outputs = []
    scratch.mkdir(parents=True, exist_ok=True)
    for triple in triples(universal):
        output = scratch / f"{MENU_BAR['executable']}-{triple}"
        run("swiftc", "-O", source, "-target", f"{triple}{MIN_MACOS}", "-o", output)
        outputs.append(output)
    lipo(outputs, destination)


def info_plist(helper, extra):
    info = {
        "CFBundleDevelopmentRegion": "en",
        "CFBundleExecutable": helper["executable"],
        "CFBundleIdentifier": helper["bundle_id"],
        "CFBundleInfoDictionaryVersion": "6.0",
        "CFBundleName": helper["name"],
        "CFBundleDisplayName": helper["name"],
        "CFBundlePackageType": "APPL",
        "CFBundleShortVersionString": PRODUCT_VERSION,
        "CFBundleVersion": PRODUCT_VERSION,
        "LSMinimumSystemVersion": MIN_MACOS,
        "LSUIElement": True,
    }
    info.update(extra)
    return plistlib.dumps(info)


def assemble(helper, binary, output, extra=None, icon=None):
    app = output / helper["app"]
    (app / "Contents/MacOS").mkdir(parents=True)
    shutil.copy2(binary, app / "Contents/MacOS" / helper["executable"])
    if icon:
        (app / "Contents/Resources").mkdir()
        shutil.copy2(icon, app / "Contents/Resources/AppIcon.icns")
    (app / "Contents/Info.plist").write_bytes(info_plist(helper, extra or {}))
    return app


def sign(app, helper, entitlements, identity="-"):
    # Inside-out: the helper's Mach-O first, then the bundle that seals Info.plist and resources.
    executable = app / "Contents/MacOS" / helper["executable"]
    flags = ["--force", "--sign", identity, "--timestamp=none", "--options", "runtime",
             "--identifier", helper["bundle_id"], "--entitlements", entitlements]
    run("codesign", *flags, executable)
    run("codesign", *flags, app)
    run("codesign", "--verify", "--deep", "--strict", "--verbose=2", app)
    details = sp.run(["codesign", "-dv", "--verbose=4", app], capture_output=True, text=True).stderr
    require(f"Identifier={helper['bundle_id']}" in details, f"Unexpected identifier for {app.name}")
    require(identity != "-" or "Signature=adhoc" in details, f"{app.name} is not ad hoc signed")
    # With a Team ID and hardened runtime the helper would demand a same-team peer, and the ad hoc
    # Agent Loft app has none. A local identity must therefore be a certificate without a team (OU).
    require(UPSTREAM_TEAM not in details and "TeamIdentifier=not set" in details,
            f"{app.name} carries a Team ID; use ad hoc signing or a local certificate without an OU")
    require("runtime" in details, f"{app.name} lacks hardened runtime")
    cdhash = re.search(r"^CDHash=([0-9a-f]+)$", details, re.M)
    return cdhash.group(1) if cdhash else ""


def scan_brand(app):
    """The helper must not name Orca in its plist, file names or user-facing binary strings."""
    problems = []
    for path in [app, *app.rglob("*")]:
        rel = path.relative_to(app.parent)
        if re.search(r"orca", path.name, re.I):
            problems.append(f"file name {rel}")
        if path.is_file() and path.name == "Info.plist":
            for key, value in plistlib.loads(path.read_bytes()).items():
                if isinstance(value, str) and re.search(r"orca|stablyai", value, re.I):
                    problems.append(f"{rel} {key}={value}")
        elif path.is_file() and path.parent.name == "MacOS":
            data = path.read_bytes()
            for m in re.finditer(rb"[ -~]{0,40}(?:\bOrca\b|stablyai|stably\.ai|6CX3WHS9HZ)[ -~]{0,40}", data):
                problems.append(f"{rel}: {m.group(0).decode('latin-1')}")
    return problems


XCTEST_SHIM = r'''
// Like XCTest, re-export Foundation to the test files.
@_exported import Foundation

public var shimFailures: [String] = []

private func record(_ message: String, _ file: StaticString, _ line: UInt) {
    shimFailures.append("\(file):\(line): \(message)")
}

open class XCTestCase: NSObject {
    public required override init() { super.init() }
    open func setUp() {}
    open func tearDown() {}
    open func setUpWithError() throws {}
    open func tearDownWithError() throws {}

    public func expectation(description: String) -> XCTestExpectation {
        XCTestExpectation(description: description)
    }

    public func wait(for expectations: [XCTestExpectation], timeout: TimeInterval,
                     file: StaticString = #filePath, line: UInt = #line) {
        let deadline = Date().addingTimeInterval(timeout)
        while !expectations.allSatisfy(\.isFulfilled) && Date() < deadline {
            RunLoop.current.run(until: Date().addingTimeInterval(0.005))
        }
        for expectation in expectations where !expectation.isFulfilled {
            record("expectation not fulfilled: \(expectation.expectationDescription)", file, line)
        }
    }
}

public final class XCTestExpectation: @unchecked Sendable {
    public let expectationDescription: String
    private let lock = NSLock()
    private var fulfilled = false
    public init(description: String) { expectationDescription = description }
    public func fulfill() { lock.lock(); fulfilled = true; lock.unlock() }
    public var isFulfilled: Bool { lock.lock(); defer { lock.unlock() }; return fulfilled }
}

public struct XCTUnwrapError: Error {}

public func XCTFail(_ message: String = "", file: StaticString = #filePath, line: UInt = #line) {
    record("XCTFail \(message)", file, line)
}

public func XCTAssertTrue(_ expression: @autoclosure () throws -> Bool, _ message: @autoclosure () -> String = "",
                          file: StaticString = #filePath, line: UInt = #line) {
    do { if try !expression() { record("XCTAssertTrue \(message())", file, line) } }
    catch { record("XCTAssertTrue threw \(error)", file, line) }
}

public func XCTAssertFalse(_ expression: @autoclosure () throws -> Bool, _ message: @autoclosure () -> String = "",
                           file: StaticString = #filePath, line: UInt = #line) {
    do { if try expression() { record("XCTAssertFalse \(message())", file, line) } }
    catch { record("XCTAssertFalse threw \(error)", file, line) }
}

public func XCTAssertNil(_ expression: @autoclosure () throws -> Any?, _ message: @autoclosure () -> String = "",
                         file: StaticString = #filePath, line: UInt = #line) {
    do { if let value = try expression() { record("XCTAssertNil got \(value) \(message())", file, line) } }
    catch { record("XCTAssertNil threw \(error)", file, line) }
}

public func XCTAssertNotNil(_ expression: @autoclosure () throws -> Any?, _ message: @autoclosure () -> String = "",
                            file: StaticString = #filePath, line: UInt = #line) {
    do { if try expression() == nil { record("XCTAssertNotNil \(message())", file, line) } }
    catch { record("XCTAssertNotNil threw \(error)", file, line) }
}

public func XCTAssertEqual<T: Equatable>(_ lhs: @autoclosure () throws -> T, _ rhs: @autoclosure () throws -> T,
                                         _ message: @autoclosure () -> String = "",
                                         file: StaticString = #filePath, line: UInt = #line) {
    do {
        let (a, b) = (try lhs(), try rhs())
        if a != b { record("XCTAssertEqual (\(a)) != (\(b)) \(message())", file, line) }
    } catch { record("XCTAssertEqual threw \(error)", file, line) }
}

public func XCTAssertThrowsError<T>(_ expression: @autoclosure () throws -> T, _ message: @autoclosure () -> String = "",
                                    file: StaticString = #filePath, line: UInt = #line,
                                    _ handler: (Error) -> Void = { _ in }) {
    do { _ = try expression(); record("XCTAssertThrowsError did not throw \(message())", file, line) }
    catch { handler(error) }
}

public func XCTUnwrap<T>(_ expression: @autoclosure () throws -> T?, _ message: @autoclosure () -> String = "",
                         file: StaticString = #filePath, line: UInt = #line) throws -> T {
    guard let value = try expression() else {
        record("XCTUnwrap nil \(message())", file, line)
        throw XCTUnwrapError()
    }
    return value
}
'''


def xctest_available():
    probe = sp.run(["xcrun", "--sdk", "macosx", "--show-sdk-platform-path"], capture_output=True, text=True)
    return probe.returncode == 0 and (
        Path(probe.stdout.strip()) / "Developer/Library/Frameworks/XCTest.framework").is_dir()


def run_swift_tests(core, scratch):
    package = core / "native/computer-use-macos"
    if xctest_available():
        run("swift", "test", "--package-path", package, "--scratch-path", scratch / "xctest-probe",
            "--build-system", "native")
        return
    print("XCTest is not installed (Command Line Tools only); running the tests against the shim.", flush=True)
    work = scratch / "shim"
    work.mkdir(parents=True)
    triple = f"{triples(False)[0]}{MIN_MACOS}"
    (work / "XCTest.swift").write_text(XCTEST_SHIM)
    run("swiftc", "-parse-as-library", "-emit-library", "-static", "-emit-module", "-module-name", "XCTest",
        "-target", triple, "-o", work / "libXCTest.a", "-emit-module-path", work / "XCTest.swiftmodule",
        work / "XCTest.swift")
    core_sources = sorted((package / "Sources/OrcaComputerUseMacOSCore").glob("*.swift"))
    run("swiftc", "-parse-as-library", "-enable-testing", "-emit-library", "-static", "-emit-module",
        "-module-name", "OrcaComputerUseMacOSCore", "-target", triple,
        "-o", work / "libOrcaComputerUseMacOSCore.a",
        "-emit-module-path", work / "OrcaComputerUseMacOSCore.swiftmodule", *core_sources)
    tests = sorted((package / "Tests/OrcaComputerUseMacOSTests").glob("*.swift"))
    calls = []
    for path in tests:
        text = path.read_text()
        for cls_match in re.finditer(r"^(?:final )?class (\w+): XCTestCase \{", text, re.M):
            for name in re.findall(r"^    func (test\w+)\(\)", text[cls_match.end():], re.M):
                calls.append((cls_match.group(1), name))
    require(calls, "No Swift tests found")
    lines = ["import Foundation", "import XCTest", "", "var failedTests: [String] = []",
             "func check<T: XCTestCase>(_ type: T.Type, _ name: String, _ body: (T) throws -> Void) {",
             "    let before = shimFailures.count",
             "    let test = T()",
             "    do { try test.setUpWithError(); test.setUp(); try body(test); test.tearDown(); try test.tearDownWithError() }",
             "    catch { shimFailures.append(\"\\(name) threw \\(error)\") }",
             "    let ok = shimFailures.count == before",
             "    print(\"\\(ok ? \"PASS\" : \"FAIL\") \\(T.self).\\(name)\")",
             "    if !ok { failedTests.append(name); shimFailures[before...].forEach { print(\"    \" + $0) } }",
             "}"]
    for cls, name in calls:
        lines.append(f'check({cls}.self, "{name}") {{ try $0.{name}() }}')
    lines += [f'print("{len(calls)} tests, \\(failedTests.count) failed")', "exit(failedTests.isEmpty ? 0 : 1)"]
    (work / "main.swift").write_text("\n".join(lines) + "\n")
    runner = work / "swift-tests"
    run("swiftc", "-suppress-warnings", "-target", triple, "-I", work, "-L", work,
        "-lXCTest", "-lOrcaComputerUseMacOSCore", "-module-name", "ShimTests",
        *tests, work / "main.swift", "-o", runner)
    run(runner)


def registered_helpers(trial):
    host = APP_IDS[int(trial)]
    return tuple(dict(h, bundle_id=host + h["bundle_id"][len(APP_IDS[0]):])
                 for h in (MENU_BAR, COMPUTER_USE))


def build_helpers(output, *, core=ROOT / ".loft-core", universal=False, test=False, identity="-"):
    """Compile, sign and verify both helpers into output, a new or empty folder. Returns the manifest."""
    require(sys.platform == "darwin", "The native helpers build on macOS only")
    for tool in ("swift", "swiftc", "codesign", "lipo", "strip", "ditto"):
        require(shutil.which(tool), f"Missing {tool}; install the Xcode Command Line Tools")
    core = Path(core).resolve()
    output = Path(output).resolve()
    require(not output.exists() or not any(output.iterdir()), f"Choose a new or empty --output folder: {output}")
    check_patched(core)
    icon = ROOT / "packaging/AppIcon.icns"
    require(icon.is_file(), f"Missing Agent Loft icon {icon}")

    trial = (core / ".loft-source").read_text().endswith("\ntrial")
    menu_spec, computer_spec = registered_helpers(trial)
    with tempfile.TemporaryDirectory(prefix="loft-native-helpers-") as folder:
        scratch = Path(folder)
        if test:
            run_swift_tests(core, scratch)
        stage = scratch / "out"
        stage.mkdir()
        entitlements = scratch / "entitlements.plist"
        entitlements.write_bytes(EMPTY_ENTITLEMENTS)

        cu_bin = scratch / "bin" / computer_spec["executable"]
        build_computer_use_binary(core, scratch / "computer-use", universal, cu_bin)
        mb_bin = scratch / "bin" / menu_spec["executable"]
        build_menu_bar_binary(core, scratch / "menu-bar", universal, mb_bin)

        computer_use = assemble(computer_spec, cu_bin, stage, icon=icon, extra={
            "CFBundleIconFile": "AppIcon",
            "NSAccessibilityUsageDescription":
                f"{NAME} Computer Use needs Accessibility permission to read and interact with app "
                f"interfaces when you ask {NAME} to use apps.",
            "NSScreenCaptureUsageDescription":
                f"{NAME} Computer Use needs Screen Recording permission to capture app windows when "
                f"you ask {NAME} to inspect your screen.",
        })
        menu_bar = assemble(menu_spec, mb_bin, stage)
        manifest = {"version": PRODUCT_VERSION, "signing": "adhoc" if identity == "-" else identity,
                    "helpers": {}}
        problems = []
        for app, helper in ((computer_use, computer_spec), (menu_bar, menu_spec)):
            cdhash = sign(app, helper, entitlements, identity)
            problems += scan_brand(app)
            binary = app / "Contents/MacOS" / helper["executable"]
            manifest["helpers"][helper["app"]] = {
                "bundleId": helper["bundle_id"],
                "executable": helper["executable"],
                "cdhash": cdhash,
                "sha256": sha256(binary.read_bytes()).hexdigest(),
                "architectures": sp.check_output(["lipo", "-archs", binary], text=True).split(),
            }
        require(not problems, "Helper still names upstream:\n  " + "\n  ".join(problems))
        # Smoke-load the hardened Computer Use binary on its no-argument path: it only prints a usage
        # error and exits 13, without opening a window or touching any TCC-protected API.
        smoke = sp.run([computer_use / "Contents/MacOS" / computer_spec["executable"]],
                       capture_output=True, text=True, timeout=30, stdin=sp.DEVNULL)
        require(smoke.returncode == 13 and "Agent Loft Computer Use provider" in smoke.stderr,
                f"Computer Use smoke run failed: {smoke.returncode} {smoke.stderr!r}")
        (stage / "native-helpers.json").write_text(json.dumps(manifest, indent=2) + "\n")
        # Publish only after both copies pass verification, even across volumes.
        output.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(dir=output.parent) as temp:
            ready = Path(temp) / "ready"
            run("ditto", stage, ready)
            for helper in (computer_spec, menu_spec):
                run("codesign", "--verify", "--deep", "--strict", ready / helper["app"])
            ready.rename(output)
    return manifest


def main():
    args = ArgumentParser(description=__doc__.splitlines()[0])
    args.add_argument("--core", type=Path, default=ROOT / ".loft-core", help="Prepared and patched source tree")
    args.add_argument("--output", type=Path, required=True, help="New folder for the two helper apps")
    args.add_argument("--universal", action="store_true", help="Build arm64 and x86_64 slices")
    args.add_argument("--test", action="store_true", help="Run the Computer Use Swift unit tests first")
    args.add_argument("--identity", default="-",
                      help="codesign identity; default ad hoc. A local certificate without a team keeps "
                           "the designated requirement, and so the TCC grants, stable across rebuilds")
    opts = args.parse_args()
    manifest = build_helpers(opts.output, core=opts.core, universal=opts.universal, test=opts.test,
                             identity=opts.identity)
    print(json.dumps(manifest, indent=2))
    print(opts.output.resolve())


if __name__ == "__main__":
    main()
