@testable import OrcaComputerUseMacOSCore
import XCTest

final class TrustedOrcaApplicationTests: XCTestCase {
    private let helper = "/Applications/Agent Loft.app/Contents/Resources/Agent Loft Computer Use.app"

    func testOnlyAgentLoftBundleIdsAreTrusted() {
        XCTAssertTrue(TrustedOrcaApplication.isTrusted(bundleId: "com.yuzheng.agentloft.studio"))
        XCTAssertTrue(TrustedOrcaApplication.isTrusted(bundleId: "com.yuzheng.agentloft.studio.trial"))
        for rejected in [
            "com.stablyai.orca", "com.stablyai.orca.dev", "com.stablyai.orca.dev.wt",
            "com.github.Electron", "com.yuzheng.agentloft.studio.computer-use",
            "com.yuzheng.agentloft.studio.menu-bar", "com.yuzheng.agentloft.studio.trial.x",
            "com.yuzheng.agentloft", "COM.YUZHENG.AGENTLOFT.STUDIO", ""
        ] {
            XCTAssertFalse(TrustedOrcaApplication.isTrusted(bundleId: rejected), rejected)
        }
    }

    func testEnclosingApplicationRequiresResourcesNesting() {
        XCTAssertEqual(
            TrustedOrcaApplication.enclosingApplicationPath(helperBundlePath: helper),
            "/Applications/Agent Loft.app"
        )
        XCTAssertEqual(
            TrustedOrcaApplication.enclosingApplicationPath(helperBundlePath: helper + "/"),
            "/Applications/Agent Loft.app"
        )
        XCTAssertNil(TrustedOrcaApplication.enclosingApplicationPath(
            helperBundlePath: "/tmp/build/Agent Loft Computer Use.app"))
        XCTAssertNil(TrustedOrcaApplication.enclosingApplicationPath(
            helperBundlePath: "/Applications/Agent Loft.app/Contents/MacOS/Agent Loft Computer Use.app"))
        XCTAssertNil(TrustedOrcaApplication.enclosingApplicationPath(
            helperBundlePath: "/Applications/Folder/Contents/Resources/Agent Loft Computer Use.app"))
    }

    func testPeerMustBeTheContainingAgentLoftApp() {
        XCTAssertTrue(TrustedOrcaApplication.isTrustedPeer(
            bundleId: "com.yuzheng.agentloft.studio.trial",
            peerBundlePath: "/Applications/Agent Loft.app",
            helperBundlePath: helper))
        XCTAssertTrue(TrustedOrcaApplication.isTrustedPeer(
            bundleId: "com.yuzheng.agentloft.studio",
            peerBundlePath: "/Applications/./Agent Loft.app/",
            helperBundlePath: helper))
    }

    func testAdHocPeerIsNotAcceptedBlindly() {
        // Right bundle id, different app: e.g. a copy or a look-alike that declares Agent Loft's id.
        XCTAssertFalse(TrustedOrcaApplication.isTrustedPeer(
            bundleId: "com.yuzheng.agentloft.studio",
            peerBundlePath: "/Users/x/Downloads/Agent Loft.app",
            helperBundlePath: helper))
        // Right app path, wrong bundle id.
        XCTAssertFalse(TrustedOrcaApplication.isTrustedPeer(
            bundleId: "com.stablyai.orca",
            peerBundlePath: "/Applications/Agent Loft.app",
            helperBundlePath: helper))
        XCTAssertFalse(TrustedOrcaApplication.isTrustedPeer(
            bundleId: nil,
            peerBundlePath: "/Applications/Agent Loft.app",
            helperBundlePath: helper))
        XCTAssertFalse(TrustedOrcaApplication.isTrustedPeer(
            bundleId: "com.yuzheng.agentloft.studio",
            peerBundlePath: nil,
            helperBundlePath: helper))
        // A helper outside any app bundle has no peer it can trust without a Team ID.
        XCTAssertFalse(TrustedOrcaApplication.isTrustedPeer(
            bundleId: "com.yuzheng.agentloft.studio",
            peerBundlePath: "/tmp/build",
            helperBundlePath: "/tmp/build/Agent Loft Computer Use.app"))
    }
}
